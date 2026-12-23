import { isHealthVisit } from '../domain/calendar'
import { insightAlert, insightsDue } from '../domain/insights'
import { newProposals, proposalAlert } from '../domain/newProposals'
import type {
  AppointmentAnnounceInput,
  AppointmentAnnounceResult,
  InsightsAnnounceInput,
  InsightsGateInput,
} from './backgroundGates.model'

/**
 * Computes the updated seen-appointment set and optional notification.
 * Waits until alert settings and cached appointments have loaded so new proposals are neither missed nor falsely announced.
 * A proposal that is not a health visit is recorded as seen but never announced.
 */
export function evaluateAppointmentAnnounce(input: AppointmentAnnounceInput): AppointmentAnnounceResult | undefined {
  if (!input.loaded) return undefined
  const found = newProposals(input.seen, input.list.filter((a) => isHealthVisit(a)))
  const nextSeen = new Set(input.list.map((a) => a.id))
  const shouldNotify = input.announce && found.length > 0 && input.reminders && input.access === 'granted'
  return {
    nextSeen,
    notification: shouldNotify ? proposalAlert(input.baby, found) : undefined,
  }
}

/** True only after alert/feature settings have loaded, no request is in flight, and insights are due. */
export function shouldFetchInsights(input: InsightsGateInput): boolean {
  if (!input.loaded || input.busy) return false
  return insightsDue({
    enabled: input.enabled,
    online: input.online,
    hasBirth: input.hasBirth,
    signature: input.signature,
    lastSignature: input.lastSignature,
    lastRun: input.lastRun,
    now: input.now,
    timing: input.timing,
  })
}

/** Returns the notification payload for newly generated insight cards, or undefined when silenced. */
export function evaluateInsightsAnnounce(input: InsightsAnnounceInput): { title: string; body: string } | undefined {
  if (input.cards.length === 0 || !input.reminders || input.access !== 'granted' || !input.featureOn) {
    return undefined
  }
  return insightAlert(input.baby, [...input.cards])
}
