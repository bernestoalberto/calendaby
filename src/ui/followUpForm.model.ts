import type { FollowUp } from '../agents/remote.model'
import type { ReminderDraft, ReminderSaveResult } from '../state/reminders.model'
import type { ReminderRingState } from './reminderDrafts.model'

/** A suggestion the parent is reviewing; a date or time the note did not state stays an empty string. */
export interface FollowUpForm {
  text: string
  date: string
  time: string
  repeat: FollowUp['repeat']
}

/** Where one suggestion stands: still editable, added as a reminder, or refused with a reason. */
export type FollowUpRowState = { kind: 'editing' } | { kind: 'saving' } | { kind: 'added' } | { kind: 'failed'; reason: string }

/** One suggestion on screen, keyed for the list. */
export interface SuggestionRowData {
  key: string
  form: FollowUpForm
  state: FollowUpRowState
}

export interface SuggestionRowProps {
  form: FollowUpForm
  state: FollowUpRowState
  /** Lines saying why an added reminder would not ring, shown under "Added". */
  warnings: readonly string[]
  onChange: (form: FollowUpForm) => void
  onAdd: () => void
}

export interface FollowUpSuggestionsProps {
  /** The saved visit note the suggestions are read from. */
  note: string
  /** Asks the server for suggestions; throws on signed out, paywall, outage or offline. */
  request: (note: string, now: Date) => Promise<FollowUp[]>
  /** Saves one reminder on this phone; never throws. */
  onAdd: (draft: ReminderDraft) => Promise<ReminderSaveResult>
  /** Whether added reminders can ring, so "Added" is not read as a promise when they cannot. */
  ringState: ReminderRingState
}
