/** How often a tracker's scheduled times repeat. */
type TrackerScheduleCadence = 'none' | 'daily' | 'weekly'

/**
 * A tracker's schedule, synced as one compact string in the tracker field `schedule`.
 * `times` are minutes after local midnight, ascending; `weekdays` are 0 (Sunday) to 6, used only when weekly.
 * `since` is when Track was last turned on (epoch ms), so a phone never back-fills before it.
 */
export interface TrackerSchedule {
  cadence: TrackerScheduleCadence
  weekdays: number[]
  times: number[]
  track: boolean
  since: number
}

/** Scheduled tracker limits, read from SQLite `settings` (seed `trackerSchedule-v1`). */
export interface TrackerScheduleConfig {
  maxTimes: number
  graceMin: number
  lookbackDays: number
  maxPendingNotifications: number
  /** How many skipped occurrence ids the phone-local skipped list keeps. */
  skippedLedgerSize: number
}
