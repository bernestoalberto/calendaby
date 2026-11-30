import { z } from 'zod'
import type { PlayClient } from './playTypes.js'
import type { SharedProvider } from './sharing.js'

// docs/PLAN_SUBSCRIPTION.md: these are our names for what Google Play reports.
export const EntitlementState = z.enum(['active', 'canceled', 'grace', 'hold', 'paused', 'pending', 'expired'])
export type EntitlementState = z.infer<typeof EntitlementState>

export interface Entitlement {
  userId: string
  productId: string
  state: EntitlementState
  expiresAt: number
  autoRenewing: boolean
  updatedAt: number
}

/** Whether a signed-in user may use the paid features: their own subscription, or any member's in their household. */
export interface Entitlements {
  isEntitled(userId: string): Promise<boolean>
}

export interface EntitlementRoutes {
  provider: SharedProvider
  /** Absent when Play is not configured: the routes answer 503 and nothing is gated. */
  play?: PlayClient
  now?: () => number
}
