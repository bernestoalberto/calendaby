import { z } from 'zod'
import type { PlayClient } from './playTypes.js'
import type { SharedProvider } from './sharing.js'
import type { StripeClient } from './stripe.model.js'

// docs/PLAN_SUBSCRIPTION.md: these are our names for what Google Play and Stripe report.
export const EntitlementState = z.enum(['active', 'canceled', 'grace', 'hold', 'paused', 'pending', 'expired'])
export type EntitlementState = z.infer<typeof EntitlementState>

export const EntitlementSource = z.enum(['play', 'stripe'])
type EntitlementSource = z.infer<typeof EntitlementSource>

export interface Entitlement {
  userId: string
  productId: string
  state: EntitlementState
  expiresAt: number
  autoRenewing: boolean
  updatedAt: number
  source?: EntitlementSource
}

/** Whether a signed-in user may use the paid features: their own subscription, or any member's in their household. */
export interface Entitlements {
  isEntitled(userId: string): Promise<boolean>
}

export interface EntitlementRoutes {
  provider: SharedProvider
  /** Absent when Play is not configured: Play routes answer 503. */
  play?: PlayClient
  /** Absent when Stripe is not configured: Stripe routes answer 503. */
  stripe?: StripeClient
  now?: () => number
}
