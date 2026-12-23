import type { Appointment } from '../domain/appointments'
import type { BabyEvent } from '../domain/events'
import type { LogGapSetting } from '../domain/logReminder'
import type { briefingAlert } from '../domain/notifications'
import type { NapAlert } from '../domain/notifications.model'
import type { Reminder } from '../domain/reminders.model'
import type { Schedule } from '../domain/schedule'
import type { DaySummary } from '../domain/summary'
import type { TimingConfig } from '../domain/timingConfig.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { MedCourse } from '../domain/medCourse.model'
import type { TrackerTimerMap } from '../domain/trackerTimers.model'
import type { NotificationAccess, WebAlertWatcher } from '../notifications.model'
import type { AppStateStore } from './appState.model'

/** The minimal changes that turn one alert schedule into the next. */
export type AlertScheduleDiff = {
  readonly unchanged: boolean
  readonly toCancel: readonly number[]
  readonly toSchedule: readonly NapAlert[]
}

export type ScheduledAlertsInput = {
  readonly reminders: boolean
  readonly notifAccess: NotificationAccess
  readonly baby: string
  readonly events: BabyEvent[]
  readonly appointments: Appointment[]
  /** The parent's saved reminders; scheduled only while the master switch and permission allow alerts. */
  readonly reminderList: readonly Reminder[]
  readonly at: number
  readonly schedule: Schedule
  readonly on: (featureId: string) => boolean
  readonly briefingTime: string
  readonly nightBriefingTime?: string
  readonly todaySummary?: DaySummary
  readonly tonight: Parameters<typeof briefingAlert>[2]
  readonly logGapSetting: LogGapSetting
  readonly timing?: TimingConfig
  readonly trackers?: readonly TrackerDef[]
  readonly trackerTimers?: TrackerTimerMap
  /** Every baby's prescription courses: a dose rings whichever baby is on screen. */
  readonly courses?: readonly MedCourse[]
  /** Baby names by child id, for the course alerts. */
  readonly babyNames?: Readonly<Record<string, string>>
}

export type AlertSyncInput = ScheduledAlertsInput & {
  /** True once the switch, permission, flags, appointments and reminders are read; before that nothing is synced. */
  readonly loaded: boolean
}

/** What to hand to `syncNapNotifications`. */
export type AlertSyncPlan = {
  readonly active: boolean
  readonly alerts: NapAlert[]
  /** Overdue reminder and course dose ids within the grace window that no cancel may remove. */
  readonly keep: number[]
}

/** What the alert sync hook needs from App; the switch, permission, reminder list and load flag come from the app state. */
export type AlertSyncSources = Omit<ScheduledAlertsInput, 'reminders' | 'notifAccess' | 'reminderList' | 'at'> & {
  /** True once the current account's saved appointments were read; before that a sync would cancel its visit alerts. */
  readonly visitsRead: boolean
}

/** Inputs for the startup load that ends with `markAlertSettingsLoaded`. */
export type AlertSettingsLoad = {
  readonly state: Pick<AppStateStore, 'setReminderList' | 'markAlertSettingsLoaded' | 'setToast'>
  /** Reads with a safe fallback (the state keeps its default); a failure is logged by name and loading goes on. */
  readonly softReads: Readonly<Record<string, Promise<unknown>>>
  /** Reads whose default would cancel pending alerts (switch, access, appointments); retried, and loaded only when all work. */
  readonly requiredReads: Readonly<Record<string, () => Promise<unknown>>>
  readonly listReminders: () => Promise<Reminder[]>
  /** Pause before the next reminder read; injected so tests do not wait. */
  readonly wait: (ms: number) => Promise<void>
}

/** What the web re-arm timer needs: a full rebuild and sync, and a way to hear about fired and cancelled alerts. */
export interface WebRearmOptions {
  readonly resync: () => void
  readonly watch: (watcher: WebAlertWatcher) => () => void
}

export type SyncAlerts = (active: boolean, alerts: NapAlert[], keep: readonly number[]) => Promise<void>

/** The cached appointments read at start; `saved` is false on a first run or when the cache could not be used. */
export interface StoredAppointments {
  list: Appointment[]
  saved: boolean
  /** The saved list belongs to another account, so this phone may still hold that account's visit alerts. */
  otherOwner?: boolean
}
