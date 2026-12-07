import { z } from 'zod'

export const StripePlan = z.enum(['monthly', 'annual'])
type StripePlan = z.infer<typeof StripePlan>

export const StripeWebhookEvent = z.looseObject({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z.looseObject({
    object: z.looseObject({
      id: z.string().optional(),
      customer: z.string().optional(),
      subscription: z.string().optional(),
      client_reference_id: z.string().optional(),
      status: z.string().optional(),
      cancel_at_period_end: z.boolean().optional(),
      current_period_end: z.number().optional(),
      trial_end: z.number().nullable().optional(),
      items: z
        .looseObject({
          data: z.array(z.looseObject({ price: z.looseObject({ product: z.string().optional() }).optional() })).optional(),
        })
        .optional(),
    }),
  }),
})

export interface StripeCheckoutInput {
  userId: string
  plan: StripePlan
  customerId?: string | null
  trialDays?: number
  successUrl: string
  cancelUrl: string
}

/** The seam to Stripe. Tests use a stand-in; only stripeClient talks to the network. */
export interface StripeClient {
  createCheckoutSession(input: StripeCheckoutInput): Promise<{ url: string }>
  createPortalSession(customerId: string, returnUrl: string): Promise<{ url: string }>
  verifyWebhook(rawBody: string, signatureHeader: string): z.infer<typeof StripeWebhookEvent>
}

export interface StripeConfig {
  secretKey: string
  webhookSecret: string
  priceMonthly: string
  priceAnnual: string
  fetch?: typeof fetch
  now?: () => number
}
