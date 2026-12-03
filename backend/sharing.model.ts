import type { SharedStore } from './household.js'

/** What every sharing route gets besides its body: the signed-in caregiver's household, never one from the request. */
export interface RouteContext {
  store: SharedStore
  userId: string
  householdId: string
  /** The app opted in to partial acceptance and reads `rejected`, so one bad event need not fail its push. */
  partial: boolean
}
