import type { AlertKind, NapAlert } from '../domain/notifications.model'
import { isDaytime, type Schedule } from '../domain/schedule'
import type { AlertScheduleDiff } from './alerts.model'

// Per owner decision: night hours silence routine alerts, except visit "in 2 hours", "time to leave", reminders and night briefings.
const QUIET_HOURS_BYPASS: ReadonlySet<AlertKind> = new Set<AlertKind>(['visit-soon', 'visit-leave', 'reminder', 'night-briefing', 'tracker-timer'])

function allowedByQuietHours(alert: NapAlert, schedule: Schedule): boolean {
  if (QUIET_HOURS_BYPASS.has(alert.kind)) return true
  return isDaytime(alert.at, schedule)
}

/** Drops alerts in the past and alerts silenced by the baby's night hours. */
export function filterScheduledAlerts(alerts: readonly NapAlert[], now: number, schedule: Schedule): NapAlert[] {
  return alerts.filter((a) => a.at > now && allowedByQuietHours(a, schedule))
}

/** What makes two alerts the same when each is posted at its own `at` (the web timers). */
function alertSignature(alert: NapAlert): string {
  return `${alert.id}|${alert.at}|${alert.title}|${alert.body}`
}

/**
 * What makes two native alerts the same: a repeating one rings by its wall-clock spec, so a `at` that moved on to the
 * next day must not reschedule it.
 */
export function nativeAlertSignature(alert: NapAlert): string {
  if (!alert.repeat) return alertSignature(alert)
  const { weekday, hour, minute } = alert.repeat
  return `${alert.id}|repeat:${weekday ?? '*'}:${hour}:${minute}|${alert.title}|${alert.body}`
}

/** Computes minimal cancel/schedule sets so unchanged notifications are never rescheduled. */
export function diffAlertSchedule(
  prev: readonly NapAlert[],
  next: readonly NapAlert[],
  signature: (alert: NapAlert) => string = alertSignature,
): AlertScheduleDiff {
  const prevById = new Map(prev.map((a) => [a.id, signature(a)]))
  const nextById = new Map(next.map((a) => [a.id, signature(a)]))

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
