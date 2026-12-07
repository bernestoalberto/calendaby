import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { StripeWebhookEvent, type StripeCheckoutInput, type StripeClient, type StripeConfig } from './stripe.model.js'

const STRIPE_API = 'https://api.stripe.com/v1'
const SIGNATURE_TOLERANCE_SEC = 300
const UrlReply = z.looseObject({ url: z.url() })

/** Reads STRIPE_* from the environment. Undefined when any required key is missing. */
export function stripeConfigFromEnv(env: NodeJS.ProcessEnv = process.env): StripeConfig | undefined {
  const {
    STRIPE_SECRET_KEY: secretKey,
    STRIPE_WEBHOOK_SECRET: webhookSecret,
    STRIPE_PRICE_MONTHLY: priceMonthly,
    STRIPE_PRICE_ANNUAL: priceAnnual,
  } = env
  return secretKey && webhookSecret && priceMonthly && priceAnnual
    ? { secretKey, webhookSecret, priceMonthly, priceAnnual }
    : undefined
}

function parseSignatureHeader(header: string): { timestamp: number; signatures: string[] } {
  let timestamp = 0
  const signatures: string[] = []
  for (const part of header.split(',')) {
    const [key, value] = part.trim().split('=')
    if (key === 't' && value) timestamp = Number(value)
    if (key === 'v1' && value) signatures.push(value)
  }
  if (!Number.isFinite(timestamp) || timestamp <= 0 || signatures.length === 0) {
    throw new Error('Invalid Stripe signature header')
  }
  return { timestamp, signatures }
}

/** Verifies Stripe's `t=...,v1=...` HMAC-SHA256 signature and timestamp tolerance. */
function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string,
  webhookSecret: string,
  nowMs: number = Date.now(),
): void {
  const { timestamp, signatures } = parseSignatureHeader(signatureHeader)
  const ageSec = Math.abs(Math.floor(nowMs / 1000) - timestamp)
  if (ageSec > SIGNATURE_TOLERANCE_SEC) throw new Error('Stripe signature timestamp out of tolerance')

  const expected = createHmac('sha256', webhookSecret).update(`${timestamp}.${rawBody}`).digest('hex')
  const expectedBuf = Buffer.from(expected, 'hex')
  const matched = signatures.some((sig) => {
    if (sig.length !== expected.length) return false
    return timingSafeEqual(Buffer.from(sig, 'hex'), expectedBuf)
  })
  if (!matched) throw new Error('Stripe signature mismatch')
}

export function stripeClient(config: StripeConfig): StripeClient {
  const http = config.fetch ?? fetch
  const now = config.now ?? Date.now

  async function postForm(path: string, params: URLSearchParams): Promise<unknown> {
    const res = await http(`${STRIPE_API}${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.secretKey}`,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: params,
    })
    if (!res.ok) throw new Error(`Stripe API ${path} failed (${res.status})`)
    return res.json()
  }

  return {
    async createCheckoutSession(input: StripeCheckoutInput) {
      const priceId = input.plan === 'annual' ? config.priceAnnual : config.priceMonthly
      const params = new URLSearchParams({
        mode: 'subscription',
        'line_items[0][price]': priceId,
        'line_items[0][quantity]': '1',
        client_reference_id: input.userId,
        'metadata[user_id]': input.userId,
        'subscription_data[metadata][user_id]': input.userId,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
      })
      if (input.customerId) params.set('customer', input.customerId)
      if (input.trialDays && input.trialDays > 0) {
        params.set('subscription_data[trial_period_days]', String(input.trialDays))
      }
      const reply = UrlReply.parse(await postForm('/checkout/sessions', params))
      return { url: reply.url }
    },

    async createPortalSession(customerId: string, returnUrl: string) {
      const params = new URLSearchParams({ customer: customerId, return_url: returnUrl })
      const reply = UrlReply.parse(await postForm('/billing_portal/sessions', params))
      return { url: reply.url }
    },

    verifyWebhook(rawBody: string, signatureHeader: string) {
      verifyStripeSignature(rawBody, signatureHeader, config.webhookSecret, now())
      return StripeWebhookEvent.parse(JSON.parse(rawBody))
    },
  }
}
