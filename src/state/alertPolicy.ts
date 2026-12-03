import type { NapAlert } from '../domain/notifications'
import { isDaytime, type Schedule } from '../domain/schedule'

export type AlertKind = 'routine' | 'visit-day-before' | 'visit-soon' | 'visit-leave'

export type AlertScheduleDiff = {
  readonly unchanged: boolean
  readonly toCancel: readonly number[]
  readonly toSchedule: readonly NapAlert[]
}

// Per owner decision: night hours silence routine alerts, except visit "in 2 hours" and "time to leave".
const QUIET_HOURS_BYPASS: ReadonlySet<AlertKind> = new Set(['visit-soon', 'visit-leave'])

export function classifyAlertKind(alert: NapAlert): AlertKind {
  if (alert.title.startsWith('Time to leave:')) return 'visit-leave'
  if (alert.title.startsWith('In 2 hours:')) return 'visit-soon'
  if (alert.title.startsWith('Tomorrow:')) return 'visit-day-before'
  return 'routine'
}

export function allowedByQuietHours(alert: NapAlert, schedule: Schedule): boolean {
  if (QUIET_HOURS_BYPASS.has(classifyAlertKind(alert))) return true
  return isDaytime(alert.at, schedule)
}

/** Drops alerts in the past and alerts silenced by the baby's night hours. */
export function filterScheduledAlerts(alerts: readonly NapAlert[], now: number, schedule: Schedule): NapAlert[] {
  return alerts.filter((a) => a.at > now && allowedByQuietHours(a, schedule))
}

function alertSignature(alert: NapAlert): string {
  return `${alert.id}|${alert.at}|${alert.title}|${alert.body}`
}

/** Computes minimal cancel/schedule sets so unchanged notifications are never rescheduled. */
export function diffAlertSchedule(prev: readonly NapAlert[], next: readonly NapAlert[]): AlertScheduleDiff {
  const prevById = new Map(prev.map((a) => [a.id, alertSignature(a)]))
  const nextById = new Map(next.map((a) => [a.id, alertSignature(a)]))

  const toCancel: number[] = []
  for (const [id, sig] of prevById) {
    if (nextById.get(id) !== sig) toCancel.push(id)
  }

  const toSchedule: NapAlert[] = []
  for (const alert of next) {
    if (prevById.get(alert.id) !== nextById.get(alert.id)) toSchedule.push(alert)
  }

  return { unchanged: toCancel.length === 0 && toSchedule.length === 0, toCancel, toSchedule }
}
