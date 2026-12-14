import type { BabyEvent } from '../domain/events.js'
import type { TrackerScheduleConfig } from '../domain/trackerSchedule.model.js'
import type { TrackerDef } from '../domain/trackerStore.model.js'
import type { DueCardView } from './trackerScheduleCard.model.js'

/** Sync reads from the settings cache and async writes to SQLite, so the schedule logic stays testable without React. */
export interface SettingsPort {
  read(key: string): string | undefined
  write(key: string, value: string): Promise<void>
}

/** Everything the schedule view needs for the active child at one moment. */
export interface TrackerScheduleInput {
  readonly trackers: readonly TrackerDef[]
  /** The active child's events only. */
  readonly events: readonly BabyEvent[]
  readonly childId: string
  readonly now: number
  readonly config: TrackerScheduleConfig
  readonly skipped: readonly string[]
}

/** Adds a skip and resolves with the stored ledger; calls run one after another. */
export type SkipOccurrence = (key: string) => Promise<string[]>

/** What App hands the schedule hook: its settings port, its tick `now`, and the active child's data. */
export interface TrackerScheduleSource {
  readonly port: SettingsPort
  readonly trackers: readonly TrackerDef[]
  /** The active child's events only (App's memoised childEvents, so the view memo holds). */
  readonly events: readonly BabyEvent[]
  readonly childId: string
  readonly now: number
}

/** The Today scheduled card for the active child, and a way to skip a time. */
export interface UseTrackerSchedule {
  readonly card: DueCardView
  readonly skip: (key: string) => Promise<void>
}
