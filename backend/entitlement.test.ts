import { createHmac, generateKeyPairSync } from 'node:crypto'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from './app.js'
import { openDb } from './db.js'
import { entitlementsFrom, handleStripeWebhook, paywallDisabled } from './entitlement.js'
import { accountIdFor, stateFromPlay, stateFromStripe, unlocks } from './entitlementState.js'
import { openShared, type SharedStore } from './household.js'
import { googlePlayClient } from './play.js'
import type { PlayClient, PlaySubscription } from './playTypes.js'
import { stripeClient } from './stripe.js'
import type { StripeCheckoutInput, StripeClient } from './stripe.model.js'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-01T12:00:00Z')
const PRODUCT = 'calendaby_monthly'
const users: Record<string, string> = { tok_mom: 'user_mom', tok_dad: 'user_dad', tok_gran: 'user_gran' }
const verify = async (token: string) => users[token] ?? null

function playSub(userId: string, over: Partial<{ state: string; expires: number; product: string; ack: string; account: string }> = {}): PlaySubscription {
  return {
    subscriptionState: over.state ?? 'SUBSCRIPTION_STATE_ACTIVE',
    acknowledgementState: over.ack ?? 'ACKNOWLEDGEMENT_STATE_PENDING',
    lineItems: [{ productId: over.product ?? PRODUCT, expiryTime: new Date(over.expires ?? NOW + 3 * DAY).toISOString(), autoRenewingPlan: { autoRenewEnabled: true } }],
    externalAccountIdentifiers: { obfuscatedExternalAccountId: over.account ?? accountIdFor(userId) },
  }
}

class StubPlay implements PlayClient {
  readonly productId = PRODUCT
  readonly purchases = new Map<string, PlaySubscription>()
  readonly acknowledged: string[] = []
  async getSubscription(token: string) {
    const sub = this.purchases.get(token)
    if (!sub) throw new Error('unknown token')
    return sub
  }
  async acknowledge(_productId: string, token: string) {
    this.acknowledged.push(token)
  }
}

let store: SharedStore
let play: StubPlay
let app: ReturnType<typeof createApp>

beforeEach(async () => {
  store = await openShared({ url: ':memory:' })
  play = new StubPlay()
  app = createApp(openDb(':memory:'), { verify, shared: async () => store, play, entitlements: entitlementsFrom(async () => store, () => NOW), now: () => NOW })
})

async function call<T = Record<string, unknown>>(who: string | undefined, op: string, body: unknown = {}) {
  const res = await app.request(`/${op}`, { method: 'POST', headers: who ? { authorization: `Bearer ${who}` } : {}, body: JSON.stringify(body) })
  return { status: res.status, body: (await res.json()) as T }
}

const TOKEN_A = 'purchase-token-aaaaaaaa'
const buy = (who: string, user: string, token: string, over: Parameters<typeof playSub>[1] = {}) => {
  play.purchases.set(token, playSub(user, over))
  return call(who, 'verifySubscription', { purchaseToken: token })
}

describe('what unlocks the extras', () => {
  const e = (state: Parameters<typeof stateFromPlay>[0], expiresAt: number) => ({ state: stateFromPlay(state), expiresAt })
  it('unlocks trial/active, canceled until it ends, and grace', () => {
    expect(unlocks(e('SUBSCRIPTION_STATE_ACTIVE', NOW + DAY), NOW)).toBe(true)
    expect(unlocks(e('SUBSCRIPTION_STATE_CANCELED', NOW + DAY), NOW)).toBe(true)
    expect(unlocks(e('SUBSCRIPTION_STATE_IN_GRACE_PERIOD', NOW - DAY), NOW)).toBe(true)
  })
  it('locks hold, paused, pending, expired, unknown and an ended "active"', () => {
    for (const s of ['SUBSCRIPTION_STATE_ON_HOLD', 'SUBSCRIPTION_STATE_PAUSED', 'SUBSCRIPTION_STATE_PENDING', 'SUBSCRIPTION_STATE_EXPIRED', 'SOMETHING_NEW']) {
      expect(unlocks(e(s, NOW + DAY), NOW)).toBe(false)
    }
    expect(unlocks(e('SUBSCRIPTION_STATE_ACTIVE', NOW - 1), NOW)).toBe(false)
    expect(unlocks(e('SUBSCRIPTION_STATE_CANCELED', NOW), NOW)).toBe(false)
  })
})

describe('verifySubscription', () => {
  it('needs a sign-in and a well-formed token', async () => {
    expect((await call(undefined, 'verifySubscription', { purchaseToken: TOKEN_A })).status).toBe(401)
    expect((await call('tok_mom', 'verifySubscription', { purchaseToken: 'x' })).status).toBe(400)
    expect((await call('tok_mom', 'verifySubscription', { purchaseToken: TOKEN_A, userId: 'other' })).status).toBe(400)
  })

  it('stores the state, acknowledges, and never returns the token', async () => {
    const res = await buy('tok_mom', 'user_mom', TOKEN_A)
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ entitled: true, state: 'active', autoRenewing: true })
    expect(JSON.stringify(res.body)).not.toContain(TOKEN_A)
    expect(play.acknowledged).toEqual([TOKEN_A])
  })

  it('does not acknowledge twice', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A, { ack: 'ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED' })
    expect(play.acknowledged).toEqual([])
  })

  it('refuses a token bought for another account', async () => {
    const res = await buy('tok_dad', 'user_mom', TOKEN_A)
    expect(res.status).toBe(400)
    expect((await call('tok_dad', 'getEntitlement')).body).toMatchObject({ entitled: false })
    expect(play.acknowledged).toEqual([])
  })

  it('refuses a replay of a token another account already holds', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A)
    // Even a token Play (wrongly) labelled with Dad's account cannot be held by two users.
    const res = await buy('tok_dad', 'user_dad', TOKEN_A)
    expect(res.status).toBe(400)
    expect((await call('tok_dad', 'getEntitlement')).body).toMatchObject({ entitled: false })
  })

  it('accepts the same user verifying again and takes the newer state', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A)
    const again = await buy('tok_mom', 'user_mom', TOKEN_A, { state: 'SUBSCRIPTION_STATE_ON_HOLD' })
    expect(again.body).toMatchObject({ entitled: false, state: 'hold' })
  })

  it('refuses another product and a token Google does not know', async () => {
    expect((await buy('tok_mom', 'user_mom', TOKEN_A, { product: 'other' })).status).toBe(400)
    expect((await call('tok_mom', 'verifySubscription', { purchaseToken: 'unknown-token-123' })).status).toBe(502)
  })

  it('answers 503 when Play is not configured', async () => {
    const bare = createApp(openDb(':memory:'), { verify, shared: async () => store })
    const res = await bare.request('/verifySubscription', { method: 'POST', headers: { authorization: 'Bearer tok_mom' }, body: JSON.stringify({ purchaseToken: TOKEN_A }) })
    expect(res.status).toBe(503)
  })
})

describe('the paywall', () => {
  const paid: [string, unknown][] = [
    ['createInvite', {}],
    ['pushChanges', { events: [], deleted: [] }],
    ['pullChanges', { since: 0 }],
    ['syncSettings', { changes: [] }],
    ['importAppointments', { now: '2026-12-01' }],
    ['listCalendar', { from: 0, to: 1 }],
  ]

  it('answers 402 on every paid route without a subscription', async () => {
    for (const [op, body] of paid) {
      const res = await call('tok_mom', op, body)
      expect(res, op).toMatchObject({ status: 402, body: { error: 'Subscription required' } })
    }
  })

  it('keeps joining, leaving, deleting and the lock status open, and logging needs no server', async () => {
    for (const op of ['householdInfo', 'deleteMyData', 'getEntitlement']) expect((await call('tok_mom', op)).status, op).toBe(200)
  })

  it('opens the paid routes once subscribed', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A)
    expect((await call('tok_mom', 'pullChanges', { since: 0 })).status).toBe(200)
    expect((await call('tok_mom', 'createInvite')).status).toBe(200)
  })

  it('locks again after the period ends', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A, { expires: NOW - 1 })
    expect((await call('tok_mom', 'pullChanges', { since: 0 })).status).toBe(402)
  })

  it('treats the household as entitled when one member is', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A)
    const invite = await call<{ code: string }>('tok_mom', 'createInvite')
    expect((await call('tok_dad', 'joinHousehold', { code: invite.body.code, name: 'Dad' })).status).toBe(200)
    expect((await call('tok_dad', 'pullChanges', { since: 0 })).status).toBe(200)
    expect((await call('tok_gran', 'pullChanges', { since: 0 })).status).toBe(402)
  })

  it('loses the household cover when the member leaves, and when the buyer deletes their data', async () => {
    await buy('tok_mom', 'user_mom', TOKEN_A)
    const invite = await call<{ code: string }>('tok_mom', 'createInvite')
    await call('tok_dad', 'joinHousehold', { code: invite.body.code, name: 'Dad' })
    expect((await call('tok_dad', 'leaveHousehold')).status).toBe(200)
    expect((await call('tok_dad', 'pullChanges', { since: 0 })).status).toBe(402)
    await call('tok_mom', 'deleteMyData')
    expect((await call('tok_mom', 'pullChanges', { since: 0 })).status).toBe(402)
  })

  it('gates nothing when signed out, or when no entitlement check is configured', async () => {
    const open = createApp(openDb(':memory:'), { shared: async () => store, entitlements: entitlementsFrom(async () => store, () => NOW) })
    const res = await open.request('/pullChanges', { method: 'POST', body: JSON.stringify({ since: 0 }) })
    expect(res.status).not.toBe(402)
    const ungated = createApp(openDb(':memory:'), { verify, shared: async () => store })
    const res2 = await ungated.request('/pullChanges', { method: 'POST', headers: { authorization: 'Bearer tok_mom' }, body: JSON.stringify({ since: 0 }) })
    expect(res2.status).toBe(200)
  })

  it('answers 503, not open, when the check itself fails', async () => {
    const broken = createApp(openDb(':memory:'), {
      verify,
      entitlements: { isEntitled: async () => { throw new Error('turso down') } },
    })
    const res = await broken.request('/listCalendar', { method: 'POST', headers: { authorization: 'Bearer tok_mom' }, body: JSON.stringify({ from: 0, to: 1 }) })
    expect(res.status).toBe(503)
  })
})

describe('getEntitlement', () => {
  it('says nothing is enforced when signed out or Play is not set up', async () => {
    const signedOut = createApp(openDb(':memory:'), { shared: async () => store, play })
    const res = await signedOut.request('/getEntitlement', { method: 'POST', body: '{}' })
    expect(await res.json()).toEqual({ enforced: false, entitled: true })
  })

  it('gives a signed-in buyer their account id for Play and the current state', async () => {
    expect((await call('tok_mom', 'getEntitlement')).body).toEqual({ enforced: true, accountId: accountIdFor('user_mom'), entitled: false })
    await buy('tok_mom', 'user_mom', TOKEN_A, { state: 'SUBSCRIPTION_STATE_CANCELED' })
    expect((await call('tok_mom', 'getEntitlement')).body).toMatchObject({ enforced: true, entitled: true, state: 'canceled' })
  })
})

describe('googlePlayClient', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } })
  const serviceAccountJson = JSON.stringify({ client_email: 'svc@example.iam', private_key: privateKey })

  function fakeFetch() {
    const calls: { url: string; method?: string; auth?: string }[] = []
    const fn = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url)
      calls.push({ url: u, method: init?.method, auth: (init?.headers as Record<string, string> | undefined)?.authorization })
      if (u.includes('oauth2')) return Response.json({ access_token: 'at', expires_in: 3600 })
      if (u.endsWith(':acknowledge')) return Response.json({})
      return Response.json(playSub('user_mom'))
    }) as typeof fetch
    return { fn, calls }
  }

  it('signs in once, reads the subscription and acknowledges, with the token escaped in the path', async () => {
    const { fn, calls } = fakeFetch()
    const client = googlePlayClient({ serviceAccountJson, packageName: 'com.example.app', productId: PRODUCT, fetch: fn, now: () => NOW })
    expect((await client.getSubscription('a/b')).subscriptionState).toBe('SUBSCRIPTION_STATE_ACTIVE')
    await client.acknowledge(PRODUCT, 'a/b')
    expect(calls.filter((c) => c.url.includes('oauth2'))).toHaveLength(1)
    expect(calls[1].url).toContain('/applications/com.example.app/purchases/subscriptionsv2/tokens/a%2Fb')
    expect(calls[1].auth).toBe('Bearer at')
    expect(calls[2].url).toContain(`/subscriptions/${PRODUCT}/tokens/a%2Fb:acknowledge`)
  })

  it('throws when Google refuses, instead of treating it as a subscription', async () => {
    const fn = (async () => new Response('no', { status: 403 })) as typeof fetch
    const client = googlePlayClient({ serviceAccountJson, packageName: 'p', productId: PRODUCT, fetch: fn })
    await expect(client.getSubscription('tok')).rejects.toThrow()
  })

  it('rejects an answer that is not a subscription', async () => {
    const fn = (async (url: string | URL | Request) => (String(url).includes('oauth2') ? Response.json({ access_token: 'at', expires_in: 3600 }) : Response.json({ hello: 1 }))) as typeof fetch
    const client = googlePlayClient({ serviceAccountJson, packageName: 'p', productId: PRODUCT, fetch: fn })
    await expect(client.getSubscription('tok')).rejects.toThrow()
  })
})

describe('stripe PWA subscription & webhooks', () => {
  const WEBHOOK_SECRET = 'whsec_test_secret'

  function signBody(body: string, timestampSec = Math.floor(NOW / 1000)): string {
    const sig = createHmac('sha256', WEBHOOK_SECRET).update(`${timestampSec}.${body}`).digest('hex')
    return `t=${timestampSec},v1=${sig}`
  }

  function makeStripeHarness() {
    const checkouts: StripeCheckoutInput[] = []
    const realClient = stripeClient({
      secretKey: 'sk_test_123',
      webhookSecret: WEBHOOK_SECRET,
      priceMonthly: 'price_mo',
      priceAnnual: 'price_yr',
      now: () => NOW,
    })
    const stubStripe: StripeClient = {
      async createCheckoutSession(input) {
        checkouts.push(input)
        return { url: `https://checkout.stripe.test/${input.plan}` }
      },
      async createPortalSession(customerId) {
        return { url: `https://billing.stripe.test/${customerId}` }
      },
      verifyWebhook: realClient.verifyWebhook,
    }
    const stripeApp = createApp(openDb(':memory:'), {
      verify,
      shared: async () => store,
      stripe: stubStripe,
      entitlements: entitlementsFrom(async () => store, () => NOW),
      now: () => NOW,
    })
    return { checkouts, stubStripe, stripeApp }
  }

  async function postStripe(stripeApp: ReturnType<typeof createApp>, token: string, op: string, body: unknown = {}) {
    const res = await stripeApp.request(`/${op}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    })
    return { status: res.status, body: (await res.json()) as Record<string, unknown> }
  }

  it('maps Stripe statuses to shared EntitlementState', () => {
    expect(stateFromStripe('trialing')).toBe('active')
    expect(stateFromStripe('active')).toBe('active')
    expect(stateFromStripe('active', true)).toBe('canceled')
    expect(stateFromStripe('past_due')).toBe('grace')
    expect(stateFromStripe('unpaid')).toBe('hold')
    expect(stateFromStripe('paused')).toBe('paused')
    expect(stateFromStripe('canceled')).toBe('expired')
  })

  it('creates monthly/annual checkout with 3-day trial once, then enforces 0 trial days', async () => {
    const { checkouts, stubStripe, stripeApp } = makeStripeHarness()
    const first = await postStripe(stripeApp, 'tok_mom', 'createCheckoutSession', { plan: 'annual' })
    expect(first.status).toBe(200)
    expect(first.body.url).toBe('https://checkout.stripe.test/annual')
    expect(checkouts[0]).toMatchObject({ userId: 'user_mom', plan: 'annual', trialDays: 3 })

    // Portal fails before a Stripe customer exists.
    expect((await postStripe(stripeApp, 'tok_mom', 'createPortalSession')).status).toBe(400)

    // Webhook records checkout completion & trial usage.
    const completed = JSON.stringify({
      id: 'evt_1',
      type: 'checkout.session.completed',
      data: { object: { client_reference_id: 'user_mom', customer: 'cus_mom_1' } },
    })
    const res = await handleStripeWebhook(
      new Request('https://example.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': signBody(completed) },
        body: completed,
      }),
      { provider: async () => store, stripe: stubStripe, now: () => NOW },
    )
    expect(res.status).toBe(200)

    // Second checkout for the same user gets 0 trial days.
    await postStripe(stripeApp, 'tok_mom', 'createCheckoutSession', { plan: 'monthly' })
    expect(checkouts[1]).toMatchObject({ userId: 'user_mom', plan: 'monthly', customerId: 'cus_mom_1', trialDays: 0 })

    // Portal now succeeds.
    const portal = await postStripe(stripeApp, 'tok_mom', 'createPortalSession')
    expect(portal.status).toBe(200)
    expect(portal.body.url).toBe('https://billing.stripe.test/cus_mom_1')
  })

  it('rejects bad webhook signatures and syncs subscription lifecycle across household', async () => {
    const { stubStripe, stripeApp } = makeStripeHarness()
    // Create household without gate, then test Stripe webhook unlocking both mom and dad.
    const inviteRes = await createApp(openDb(':memory:'), { verify, shared: async () => store }).request('/createInvite', {
      method: 'POST',
      headers: { authorization: 'Bearer tok_mom' },
      body: '{}',
    })
    const { code } = (await inviteRes.json()) as { code: string }
    expect((await postStripe(stripeApp, 'tok_dad', 'joinHousehold', { code, name: 'Dad' })).status).toBe(200)

    const badRes = await handleStripeWebhook(
      new Request('https://example.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': 't=123,v1=deadbeef' },
        body: '{}',
      }),
      { provider: async () => store, stripe: stubStripe, now: () => NOW },
    )
    expect(badRes.status).toBe(400)

    const sendEvent = async (payload: object) => {
      const body = JSON.stringify(payload)
      return handleStripeWebhook(
        new Request('https://example.test/api/stripe/webhook', {
          method: 'POST',
          headers: { 'stripe-signature': signBody(body) },
          body,
        }),
        { provider: async () => store, stripe: stubStripe, now: () => NOW },
      )
    }

    // Active trial unlocks both Mom and Dad.
    await sendEvent({
      id: 'evt_sub_1',
      type: 'customer.subscription.created',
      data: {
        object: {
          id: 'sub_123',
          customer: 'cus_mom_1',
          status: 'trialing',
          cancel_at_period_end: false,
          current_period_end: Math.floor((NOW + 3 * DAY) / 1000),
          trial_end: Math.floor((NOW + 3 * DAY) / 1000),
          metadata: { user_id: 'user_mom' },
        },
      },
    })
    expect((await postStripe(stripeApp, 'tok_mom', 'getEntitlement')).body).toMatchObject({
      enforced: true,
      entitled: true,
      state: 'active',
      source: 'stripe',
    })
    expect((await postStripe(stripeApp, 'tok_dad', 'pullChanges', { since: 0 })).status).toBe(200)

    // Canceled at period end stays unlocked until period end.
    await sendEvent({
      id: 'evt_sub_2',
      type: 'customer.subscription.updated',
      data: {
        object: {
          id: 'sub_123',
          customer: 'cus_mom_1',
          status: 'active',
          cancel_at_period_end: true,
          current_period_end: Math.floor((NOW + 3 * DAY) / 1000),
        },
      },
    })
    expect((await postStripe(stripeApp, 'tok_mom', 'getEntitlement')).body).toMatchObject({
      entitled: true,
      state: 'canceled',
      autoRenewing: false,
      source: 'stripe',
    })

    // Deleted subscription locks the household.
    await sendEvent({
      id: 'evt_sub_3',
      type: 'customer.subscription.deleted',
      data: {
        object: {
          id: 'sub_123',
          customer: 'cus_mom_1',
          status: 'canceled',
          current_period_end: Math.floor((NOW - 1000) / 1000),
        },
      },
    })
    expect((await postStripe(stripeApp, 'tok_mom', 'getEntitlement')).body).toMatchObject({ entitled: false, state: 'expired' })
    expect((await postStripe(stripeApp, 'tok_dad', 'pullChanges', { since: 0 })).status).toBe(402)
  })
})

describe('paywallDisabled', () => {
  it('is true only when DISABLE_PAYWALL=1 outside Vercel production', () => {
    expect(paywallDisabled({})).toBe(false)
    expect(paywallDisabled({ DISABLE_PAYWALL: '0' })).toBe(false)
    expect(paywallDisabled({ DISABLE_PAYWALL: '1' })).toBe(true)
    expect(paywallDisabled({ DISABLE_PAYWALL: '1', VERCEL_ENV: 'preview' })).toBe(true)
    expect(paywallDisabled({ DISABLE_PAYWALL: '1', VERCEL_ENV: 'production' })).toBe(false)
  })
})
