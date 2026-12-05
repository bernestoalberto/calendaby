import type { Hono, MiddlewareHandler } from 'hono'
import { z } from 'zod'
import { accountIdFor, stateFromPlay, unlocks } from './entitlementState.js'
import type { Entitlement, EntitlementRoutes, Entitlements } from './entitlementTypes.js'
import type { Env, SharedProvider } from './sharing.js'

// Server routes behind the paywall (docs/PLAN_SUBSCRIPTION.md). Joining, leaving, deleting data and reading the lock stay open.
// Which route belongs to which feature is logic, not a choice; the on-device `features` table decides what the screens show.
export const PAID_ROUTES = ['/importAppointments', '/listCalendar', '/createInvite', '/pushChanges', '/pullChanges', '/syncSettings', '/syncTrackers']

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
const None = z.strictObject({})

export function mountEntitlement(app: Hono<Env>, { provider, play, now = Date.now }: EntitlementRoutes) {
  app.post('/verifySubscription', async (c) => {
    const body = VerifyInput.safeParse(await c.req.json().catch(() => null))
    if (!body.success) return c.json({ error: 'Bad request' }, 400)
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (!play) return c.json({ error: 'Subscriptions are not set up yet' }, 503)
    const { purchaseToken } = body.data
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

  app.post('/getEntitlement', async (c) => {
    if (!None.safeParse(await c.req.json().catch(() => null)).success) return c.json({ error: 'Bad request' }, 400)
    const userId = c.get('userId')
    // Nothing to enforce: signed out, or Play not configured.
    if (!userId || !play) return c.json({ enforced: false, entitled: true })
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

const describe = (e: Entitlement, at: number) => ({
  entitled: unlocks(e, at),
  state: e.state,
  expiresAt: e.expiresAt,
  autoRenewing: e.autoRenewing,
})
