import { createHash } from 'node:crypto'
import type { Entitlement, EntitlementState } from './entitlementTypes.js'

/** Play's subscriptionState values. Anything we do not know is treated as expired, so a new state never unlocks by accident. */
const PLAY_STATES: Record<string, EntitlementState> = {
  SUBSCRIPTION_STATE_ACTIVE: 'active',
  SUBSCRIPTION_STATE_CANCELED: 'canceled',
  SUBSCRIPTION_STATE_IN_GRACE_PERIOD: 'grace',
  SUBSCRIPTION_STATE_ON_HOLD: 'hold',
  SUBSCRIPTION_STATE_PAUSED: 'paused',
  SUBSCRIPTION_STATE_PENDING: 'pending',
}

export const stateFromPlay = (playState: string): EntitlementState => PLAY_STATES[playState] ?? 'expired'

const STRIPE_STATES: Record<string, EntitlementState> = {
  trialing: 'active',
  active: 'active',
  past_due: 'grace',
  unpaid: 'hold',
  paused: 'paused',
  incomplete: 'pending',
}

/** Maps a Stripe subscription status (and cancel_at_period_end flag) to our shared EntitlementState. */
export function stateFromStripe(stripeStatus: string, cancelAtPeriodEnd = false): EntitlementState {
  const mapped = STRIPE_STATES[stripeStatus] ?? 'expired'
  return cancelAtPeriodEnd && mapped === 'active' ? 'canceled' : mapped
}

/**
 * Active (which includes the free trial) and canceled-but-not-yet-expired unlock the extras, and so does Play's grace
 * period. Hold, paused, pending and expired do not. A stored "active" whose end has passed no longer counts, so a missed
 * notification cannot leave it unlocked for good.
 */
export function unlocks(e: Pick<Entitlement, 'state' | 'expiresAt'>, now: number): boolean {
  if (e.state === 'grace') return true
  return (e.state === 'active' || e.state === 'canceled') && e.expiresAt > now
}

/**
 * What goes to Play as obfuscatedExternalAccountId when the phone buys, and what we compare it with afterwards, so a
 * purchase token cannot be replayed from another account. A hash, never the Clerk id itself.
 */
export const accountIdFor = (userId: string): string => createHash('sha256').update(`calendaby:${userId}`).digest('hex')
