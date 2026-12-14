import type { TrackerScheduleConfig } from './trackerSchedule.model.js'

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

/** Where a scheduled time stands: skipped, then done, then upcoming, due or missed by the clock. */
export type OccurrenceStatus = 'upcoming' | 'due' | 'done' | 'missed' | 'skipped'

/** A planned time with its status and, when done, the entry that satisfied it. */
export interface ClassifiedOccurrence extends TrackerOccurrence {
  readonly status: OccurrenceStatus
  readonly entryId?: string
}

/** Settings the matcher needs; graceMin opens each time's window that many minutes early. */
export type MatchConfig = Pick<TrackerScheduleConfig, 'graceMin'>

/** One occurrence's matching span, inclusive at both ends, in epoch ms. */
export interface MatchSpan {
  readonly lower: number
  readonly upper: number
}
