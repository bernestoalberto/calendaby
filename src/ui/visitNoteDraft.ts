import type { BabyEvent } from '../domain/events'
import { isVisitNote } from '../domain/visitNotes'
import type { VisitNote } from '../domain/visitNotes.model'
import type { NoteDraftEvent, VisitNoteDraft, VisitTarget } from './visitNoteDraft.model'

/** The longest new text the box takes. The data layer has no limit, so older long notes are never cut. */
export const VISIT_NOTE_MAX_CHARS = 4000

const PHRASE_GAP = ' '

export function listVisitNotes(events: readonly BabyEvent[]): VisitNote[] {
  return events.filter(isVisitNote).sort((a, b) => b.at - a.at)
}

/** The box's limit: 4000, or the length of text that is already longer. */
export const noteLimit = (text: string): number => Math.max(VISIT_NOTE_MAX_CHARS, text.length)

/** Adds a spoken phrase to the end of the text; text already at or past the limit stays as it is. */
export function appendPhrase(text: string, phrase: string): string {
  const joined = text.trim() ? `${text.trimEnd()}${PHRASE_GAP}${phrase.trim()}` : phrase.trim()
  return text.length >= VISIT_NOTE_MAX_CHARS ? text : joined.slice(0, VISIT_NOTE_MAX_CHARS)
}

export const blankDraft = (): VisitNoteDraft => ({ text: '', visit: {} })

export const draftForVisit = (a: VisitTarget): VisitNoteDraft => ({ text: '', visit: { appointmentId: a.id, title: a.title } })

export const draftFromNote = (n: VisitNote): VisitNoteDraft => ({ id: n.id, text: n.note, visit: n.visit })

/** True when the draft holds typed or spoken text that is not saved yet. */
export function isDirty(d: VisitNoteDraft | null, notes: readonly VisitNote[]): boolean {
  if (!d) return false
  const saved = d.id ? (notes.find((n) => n.id === d.id)?.note ?? '') : ''
  return d.text.trim() !== saved.trim()
}

/**
 * The note event to save, or undefined when nothing is written.
 * An edit starts from the original event (child, time, other fields) and only changes the text and visit link.
 */
export function toNoteDraft(d: VisitNoteDraft, at: number, original?: VisitNote): NoteDraftEvent | undefined {
  const note = d.text.trim()
  if (!note) return undefined
  if (!original) return { kind: 'note', at, note, visit: d.visit }
  const { id: _id, loggedBy: _by, ...rest } = original
  return { ...rest, note, visit: d.visit }
}
