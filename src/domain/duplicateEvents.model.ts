import type { BabyEvent } from './events.js'

/** A pair of entries logged by two different caregivers within the duplicate window. */
export interface CoParentDuplicate {
  readonly key: string
  readonly eventIds: readonly [string, string]
  readonly kind: BabyEvent['kind']
  readonly at: number
  readonly caregivers: readonly [string, string]
  readonly message: string
}
