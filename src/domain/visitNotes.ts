import type { BabyEvent } from './events.js'
import { withoutVaccineDetails } from './vaccineReport.js'
import type { VisitNote } from './visitNotes.model.js'

/** The most entries the assistant API accepts; the latest matter most. */
const AGENT_EVENT_LIMIT = 500

export const isVisitNote = (e: BabyEvent): e is VisitNote => e.kind === 'note' && e.visit !== undefined

/**
 * What the assistant may see of the log: visit notes are left out, and vaccine entries lose place, lot and note.
 * Every request to the assistant goes through this.
 */
export function forAgent(events: readonly BabyEvent[]): BabyEvent[] {
  return events.filter((e) => !isVisitNote(e)).map(withoutVaccineDetails).slice(-AGENT_EVENT_LIMIT)
}
