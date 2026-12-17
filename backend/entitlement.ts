import type { Context, Hono, MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { accountIdFor, stateFromPlay, stateFromStripe, unlocks } from './entitlementState.js'
import type { Entitlement, EntitlementRoutes, Entitlements } from './entitlementTypes.js'
import type { Env, SharedProvider } from './sharing.js'
import { StripePlan, type StripeClient } from './stripe.model.js'

// Server routes behind the paywall (docs/PLAN_SUBSCRIPTION.md). Joining, leaving, deleting data and reading the lock stay open.
// Which route belongs to which feature is logic, not a choice; the on-device `features` table decides what the screens show.
export const PAID_ROUTES = ['/importAppointments', '/listCalendar', '/createInvite', '/pushChanges', '/pullChanges', '/syncSettings', '/syncTrackers', '/syncChildren', '/suggestFollowUps']

/** Dev/preview bypass: keeps paid routes open when DISABLE_PAYWALL=1 outside Vercel production. */
export function paywallDisabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.DISABLE_PAYWALL === '1' && env.VERCEL_ENV !== 'production'
}

export function entitlementsFrom(provider: SharedProvider, now: () => number = Date.now): Entitlements {
  return {
    async isEntitled(userId) {
      const rows = await (await provider()).entitlementsFor(userId)
      return rows.some((e) => unlocks(e, now()))
    },
  }
}

/** 402 for a signed-in user without a subscription. Signed out (no Clerk key: local dev, tests) is never gated. */
export function requireEntitlement(entitlements: Entitlements): MiddlewareHandler<Env> {
  return async (c, next) => {
    const userId = c.get('userId')
    if (!userId) return next()
    let entitled: boolean
    try {
      entitled = await entitlements.isEntitled(userId)
    } catch (err) {
      console.error('entitlement check failed', err)
      return c.json({ error: 'Could not check the subscription' }, 503)
    }
    return entitled ? next() : c.json({ error: 'Subscription required' }, 402)
  }
}

const VerifyInput = z.strictObject({ purchaseToken: z.string().trim().min(10).max(4096) })
const CheckoutInput = z.strictObject({ plan: StripePlan })
const None = z.strictObject({})
const STRIPE_TRIAL_DAYS = 3

async function parseAuthed<S extends z.ZodType>(c: Context<Env>, schema: S): Promise<{ userId: string; data: z.infer<S> } | Response> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Bad request' }, 400)
  const userId = c.get('userId')
  if (!userId) return c.json({ error: 'Sign in required' }, 401)
  return { userId, data: parsed.data }
}

export function mountEntitlement(app: Hono<Env>, { provider, play, stripe, now = Date.now }: EntitlementRoutes) {
  app.post('/verifySubscription', async (c) => {
    const req = await parseAuthed(c, VerifyInput)
    if (req instanceof Response) return req
    if (!play) return c.json({ error: 'Subscriptions are not set up yet' }, 503)
    const { userId, data: { purchaseToken } } = req
    try {
      const sub = await play.getSubscription(purchaseToken)
      // A token bought for another account is refused with the same words as an unknown one.
      const line = sub.lineItems.find((l) => l.productId === play.productId)
      if (!line || sub.externalAccountIdentifiers?.obfuscatedExternalAccountId !== accountIdFor(userId)) {
        return c.json({ error: 'That purchase could not be verified' }, 400)
      }
      const entitlement: Entitlement = {
        userId,
        productId: line.productId,
        state: stateFromPlay(sub.subscriptionState),
        expiresAt: Date.parse(line.expiryTime),
        autoRenewing: line.autoRenewingPlan?.autoRenewEnabled === true,
        updatedAt: now(),
        source: 'play',
      }
      if ((await (await provider()).putEntitlement(entitlement, purchaseToken)) === 'token_in_use') {
        return c.json({ error: 'That purchase could not be verified' }, 400)
      }
      // After saving, so a purchase we could not record is not acknowledged. Play keeps 3 days to retry.
      if (sub.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING') await play.acknowledge(line.productId, purchaseToken)
      return c.json(describe(entitlement, now()))
    } catch (err) {
      console.error('subscription verification failed', err)
      return c.json({ error: 'Could not verify the purchase' }, 502)
    }
  })

  app.post('/createCheckoutSession', async (c) => {
    const req = await parseAuthed(c, CheckoutInput)
    if (req instanceof Response) return req
    if (!stripe) return c.json({ error: 'Web checkout is not set up yet' }, 503)
    const { userId, data: { plan } } = req
    try {
      const existing = await (await provider()).getStripeCustomer(userId)
      const origin = new URL(c.req.url).origin
      const { url } = await stripe.createCheckoutSession({
        userId,
        plan,
        customerId: existing?.customerId,
        trialDays: existing?.trialUsed ? 0 : STRIPE_TRIAL_DAYS,
        successUrl: `${origin}/?checkout=success`,
        cancelUrl: `${origin}/?checkout=cancel`,
      })
      return c.json({ url })
    } catch (err) {
      console.error('stripe checkout failed', err)
      return c.json({ error: 'Could not start checkout' }, 502)
    }
  })

  app.post('/createPortalSession', async (c) => {
    const req = await parseAuthed(c, None)
    if (req instanceof Response) return req
    if (!stripe) return c.json({ error: 'Web checkout is not set up yet' }, 503)
    try {
      const existing = await (await provider()).getStripeCustomer(req.userId)
      if (!existing?.customerId) return c.json({ error: 'No web subscription found' }, 400)
      const origin = new URL(c.req.url).origin
      const { url } = await stripe.createPortalSession(existing.customerId, `${origin}/`)
      return c.json({ url })
    } catch (err) {
      console.error('stripe portal failed', err)
      return c.json({ error: 'Could not open billing portal' }, 502)
    }
  })

  app.post('/getEntitlement', async (c) => {
    if (!None.safeParse(await c.req.json().catch(() => null)).success) return c.json({ error: 'Bad request' }, 400)
    const userId = c.get('userId')
    // Nothing to enforce: signed out, or neither Play nor Stripe configured.
    if (!userId || (!play && !stripe)) return c.json({ enforced: false, entitled: true })
    try {
      const rows = await (await provider()).entitlementsFor(userId)
      const best = rows.find((e) => unlocks(e, now())) ?? rows.find((e) => e.userId === userId)
      return c.json({ enforced: true, accountId: accountIdFor(userId), ...(best ? describe(best, now()) : { entitled: false }) })
    } catch (err) {
      console.error('entitlement lookup failed', err)
      return c.json({ error: 'Could not check the subscription' }, 503)
    }
  })
}

const SUBSCRIPTION_EVENTS = new Set([
  'customer.subscription.created',
  'customer.subscription.updated',
  'customer.subscription.deleted',
])

type StripeEvent = ReturnType<StripeClient['verifyWebhook']>
type SharedStore = Awaited<ReturnType<SharedProvider>>

async function syncStripeSubscription(store: SharedStore, event: StripeEvent, at: number): Promise<void> {
  const obj = event.data.object
  const rawMeta = (obj as { metadata?: { user_id?: unknown } }).metadata?.user_id
  const metadataUser = typeof rawMeta === 'string' ? rawMeta : undefined
  const userId = metadataUser ?? (obj.customer ? await store.userByStripeCustomer(obj.customer) : undefined)
  if (!userId || !obj.id) return

  const state = event.type === 'customer.subscription.deleted'
    ? 'expired'
    : stateFromStripe(obj.status ?? 'expired', obj.cancel_at_period_end === true)
  const hadTrial = obj.status === 'trialing' || Boolean(obj.trial_end)
  if (obj.customer) await store.upsertStripeCustomer(userId, obj.customer, hadTrial, at)

  await store.putEntitlement(
    {
      userId,
      productId: obj.items?.data?.[0]?.price?.product ?? 'calendaby_pro',
      state,
      expiresAt: (obj.current_period_end ?? 0) * 1000,
      autoRenewing: state === 'active' && obj.cancel_at_period_end !== true,
      updatedAt: at,
      source: 'stripe',
    },
    `stripe:${obj.id}`,
  )
}

export async function handleStripeWebhook(
  request: Request,
  { provider, stripe, now = Date.now }: { provider: SharedProvider; stripe?: StripeClient; now?: () => number },
): Promise<Response> {
  if (!stripe) return Response.json({ error: 'Stripe is not configured' }, { status: 503 })
  const sig = request.headers.get('stripe-signature') ?? ''
  const rawBody = await request.text()
  let event: StripeEvent
  try {
    event = stripe.verifyWebhook(rawBody, sig)
  } catch {
    return Response.json({ error: 'Invalid signature' }, { status: 400 })
  }

  const store = await provider()
  const obj = event.data.object
  const at = now()

  if (event.type === 'checkout.session.completed') {
    if (obj.client_reference_id) await store.upsertStripeCustomer(obj.client_reference_id, obj.customer ?? null, true, at)
    return Response.json({ received: true })
  }

  if (SUBSCRIPTION_EVENTS.has(event.type)) await syncStripeSubscription(store, event, at)
  return Response.json({ received: true })
}

const describe = (e: Entitlement, at: number) => ({
  entitled: unlocks(e, at),
  state: e.state,
  expiresAt: e.expiresAt,
  autoRenewing: e.autoRenewing,
  source: e.source ?? 'play',
})
