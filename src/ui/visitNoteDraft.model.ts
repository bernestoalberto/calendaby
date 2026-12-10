import type { Appointment } from '../domain/appointments'
import type { DraftEvent } from '../domain/events'
import type { VisitNote } from '../domain/visitNotes.model'
import type { FollowUpSuggestionsProps } from './followUpForm.model'

/** The note being written: `id` is set when an existing note is edited. */
export interface VisitNoteDraft {
  id?: string
  text: string
  visit: VisitNote['visit']
}

/** The note event a draft becomes. */
export type NoteDraftEvent = Extract<DraftEvent, { kind: 'note' }>

/** A doctor visit a note can be added to. */
export type VisitTarget = Pick<Appointment, 'id' | 'title'>

export interface VisitNotesProps {
  notes: readonly VisitNote[]
  /** Saves a new note or, when `id` is given, changes that one. Returns a problem to show, if any. */
  onSave: (draft: NoteDraftEvent, id?: string) => Promise<string | undefined>
  /** The visit a note is being started for, set by "Add note" on a doctor visit. */
  startFor?: VisitTarget
  onStarted?: () => void
  /** When all three are given, each saved note offers "Suggest reminders". */
  requestFollowUps?: FollowUpSuggestionsProps['request']
  onAddReminder?: FollowUpSuggestionsProps['onAdd']
  reminderRing?: FollowUpSuggestionsProps['ringState']
}
