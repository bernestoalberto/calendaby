/** The planning window `[startMs, endMs)`: local midnight lookbackDays back to the next local midnight. */
export interface ScheduleWindow {
  readonly startMs: number
  readonly endMs: number
}

/** One planned scheduled-tracker time for the active child. Status (due, missed, done) is worked out later. */
export interface TrackerOccurrence {
  /** `trackerId:childId:YYYY-MM-DD-HHMM`, stable across phones. */
  readonly key: string
  readonly trackerId: string
  readonly childId: string
  /** Epoch ms of the local clock time on that day. */
  readonly at: number
  /** Nominal minutes after local midnight, from the schedule. */
  readonly minute: number
  readonly skipped: boolean
}

/** What every per-day planning step needs besides the tracker. */
export interface PlanContext {
  readonly childId: string
  readonly window: ScheduleWindow
  readonly skipped: ReadonlySet<string>
}