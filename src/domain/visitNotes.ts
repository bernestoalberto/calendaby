import type { BabyEvent } from './events.js'
import { withoutVaccineDetails } from './vaccineReport.js'
import type { VisitNote } from './visitNotes.model.js'

/** The most entries the assistant API accepts; the latest matter most. */
const AGENT_EVENT_LIMIT = 500

export const isVisitNote = (e: BabyEvent): e is VisitNote => e.kind === 'note' && e.visit !== undefined

/** A note's picture is the parent's; the assistant gets the words only, not even the picture's id. */
function withoutPhoto(e: BabyEvent): BabyEvent {
  if (e.kind !== 'note' || !e.photo) return e
  const { photo: _photo, ...rest } = e
  return rest
}

/**
 * What the assistant may see of the log: visit notes are left out, and vaccine entries lose place, lot and note.
 * Every request to the assistant goes through this.
 */
export function forAgent(events: readonly BabyEvent[]): BabyEvent[] {
  return events.filter((e) => !isVisitNote(e)).map(withoutVaccineDetails).map(withoutPhoto).slice(-AGENT_EVENT_LIMIT)
}
