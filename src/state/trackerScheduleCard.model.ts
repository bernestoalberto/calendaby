import type { ClassifiedOccurrence, OccurrenceStatus } from '../domain/trackerSchedulePlan.model.js'
import type { TrackerDef } from '../domain/trackerStore.model.js'

/** Why a row is on the Today scheduled card. */
export type DueRowKind = 'missed' | 'due' | 'next'

/** One row of the Today scheduled card. */
export interface DueRow {
  readonly key: string
  readonly trackerId: string
  /** Tracker label and clock, e.g. `Vitamin D 08:00`. */
  readonly label: string
  readonly at: number
  /** The scheduled clock time `HH:MM`, from the schedule (not the DST-resolved instant). */
  readonly clock: string
  readonly status: OccurrenceStatus
  readonly kind: DueRowKind
  /** Done opens the log sheet: missed rows, and trackers with no one-tap default amount. */
  readonly needsSheet: boolean
}

/** The card's rows plus how many missed times the cap left out. */
export interface DueCardView {
  readonly rows: readonly DueRow[]
  readonly moreMissed: number
}

/** A classified time paired with its active tracker, while the card rows are chosen. */
export interface Listed {
  readonly o: ClassifiedOccurrence
  readonly tracker: TrackerDef
}
