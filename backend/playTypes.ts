import { z } from 'zod'

/** The part of Play's subscriptionsv2 answer we use. Loose, so a field Google adds later does not break us. */
export const PlaySubscription = z.looseObject({
  subscriptionState: z.string(),
  acknowledgementState: z.string().optional(),
  lineItems: z
    .array(
      z.looseObject({
        productId: z.string(),
        expiryTime: z.string().refine((t) => !Number.isNaN(Date.parse(t)), 'expiryTime is not a date'),
        autoRenewingPlan: z.looseObject({ autoRenewEnabled: z.boolean().optional() }).optional(),
      }),
    )
    .min(1),
  externalAccountIdentifiers: z.looseObject({ obfuscatedExternalAccountId: z.string().optional() }).optional(),
})
export type PlaySubscription = z.infer<typeof PlaySubscription>

/** The seam to Google Play. Tests use a stand-in; only googlePlayClient talks to the network. */
export interface PlayClient {
  readonly productId: string
  getSubscription(purchaseToken: string): Promise<PlaySubscription>
  /** Play refunds a purchase that is not acknowledged within 3 days. */
  acknowledge(productId: string, purchaseToken: string): Promise<void>
}

export interface PlayConfig {
  serviceAccountJson: string
  packageName: string
  productId: string
  fetch?: typeof fetch
  now?: () => number
}
