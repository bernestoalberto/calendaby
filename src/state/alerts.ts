import { appointmentAlerts } from '../domain/appointmentAlerts'
import { logGap } from '../domain/logReminder'
import { briefingAlert, logGapAlert, nightBriefingAlert, smartAlerts } from '../domain/notifications'
import { DEFAULT_SETTINGS } from '../domain/options'
import type { NapAlert } from '../domain/notifications.model'
import { courseAlerts, recentCourseAlertIds } from '../domain/medCourse'
import { recentReminderIds, reminderAlerts } from '../domain/reminders'
import { trackerTimerAlerts } from '../domain/trackerTimers'
import { filterScheduledAlerts } from './alertPolicy'
import type { AlertSyncInput, AlertSyncPlan, ScheduledAlertsInput, SyncAlerts, WebRearmOptions } from './alerts.model'

const SYNC_FAILED_LOG = 'Could not update alerts'
/** On web the alerts are built and synced again at least this often, so later ones get armed and repeats roll over. */
export const WEB_REARM_INTERVAL_MS = 3 * 3_600_000

/**
 * Web only: re-syncs after an armed alert fires and every `WEB_REARM_INTERVAL_MS`. Stops when every notification is
 * cancelled or when the returned function runs (unmount).
 */
export function startWebRearm({ resync, watch }: WebRearmOptions): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined
  const arm = () => {
    timer = setTimeout(run, WEB_REARM_INTERVAL_MS)
  }
  const run = () => {
    clearTimeout(timer)
    resync()
    arm()
  }
  const stop = () => {
    clearTimeout(timer)
    unwatch()
  }
  const unwatch = watch({ fired: run, cancelled: stop })
  arm()
  return stop
}

/** Computes the scheduled notification list when reminders are enabled and permission is granted. */
export function buildScheduledAlerts(input: ScheduledAlertsInput): NapAlert[] {
  if (!alertsActive(input)) return []
  const raw = [
    ...smartAlerts(input.baby, input.events, input.at, input.schedule, input.on, input.timing),
    ...(input.on('alertBriefing') ? [briefingAlert(input.baby, input.briefingTime, input.tonight, input.at)] : []),
    ...(input.on('alertNightBriefing')
      ? [
          nightBriefingAlert(
            input.baby,
            input.nightBriefingTime ?? DEFAULT_SETTINGS.nightBriefingTime,
            input.todaySummary,
            input.tonight,
            input.at,
          ),
        ]
      : []),
    ...(input.on('alertNoLogs') ? logGapAlert(input.baby, logGap(input.events, input.logGapSetting, input.at, input.schedule), input.at) : []),
    ...appointmentAlerts(input.baby, input.appointments, input.events, input.at, input.schedule, input.timing),
    ...reminderAlerts(input.baby, input.reminderList, input.at),
    ...courseAlerts(input.courses ?? [], input.babyNames ?? {}, input.at),
    ...trackerTimerAlerts(input.trackerTimers ?? {}, input.trackers ?? [], input.at),
  ]
  return filterScheduledAlerts(raw, input.at, input.schedule)
}

const alertsActive = (input: Pick<ScheduledAlertsInput, 'reminders' | 'notifAccess'>): boolean =>
  input.reminders && input.notifAccess === 'granted'

/**
 * What to sync, or undefined before the alert settings load. Syncing the empty pre-load list would cancel
 * every alert still pending on Android at cold start.
 */
export function alertSyncPlan(input: AlertSyncInput): AlertSyncPlan | undefined {
  if (!input.loaded) return undefined
  const active = alertsActive(input)
  return { active, alerts: buildScheduledAlerts(input), keep: active ? [...recentReminderIds(input.reminderList, input.at), ...recentCourseAlertIds(input.courses ?? [], input.at)] : [] }
}

/** Syncs the planned alerts; a failure is logged and reported through `onFail`, and the next sync tries again. */
export function syncScheduledAlerts(input: AlertSyncInput, sync: SyncAlerts, onFail: () => void): void {
  const plan = alertSyncPlan(input)
  if (!plan) return
  sync(plan.active, plan.alerts, plan.keep).catch((err: unknown) => {
    console.warn(SYNC_FAILED_LOG, err)
    onFail()
  })
}
