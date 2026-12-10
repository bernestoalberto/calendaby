import type { Reminder } from '../domain/reminders.model'
import type { AppStateStore } from '../state/appState.model'
import type { ReminderActions } from '../state/reminders.model'

/** How a reminder repeats, as the form's select offers it. */
export type RepeatKind = Reminder['repeat']['kind']

/** The reminder form's fields; every repeat field is kept so switching the select loses nothing. */
export interface ReminderForm {
  readonly slot?: number
  readonly text: string
  readonly time: string
  readonly kind: RepeatKind
  /** Local YYYY-MM-DD, used when `kind` is 'once'. */
  readonly date: string
  /** 1 = Sunday .. 7 = Saturday, used when `kind` is 'weekdays'. */
  readonly days: readonly number[]
  readonly enabled: boolean
}

/** A weekday checkbox: its Calendar number and its label. */
export interface WeekdayOption {
  readonly day: number
  readonly label: string
}

/** Props of the date or weekday fields under the repeat select. */
export interface RepeatFieldsProps {
  readonly form: ReminderForm
  readonly onChange: (next: ReminderForm) => void
}

/** Props of the add and edit sheet; `onSave` resolves to the reason when nothing was saved. */
export interface ReminderSheetProps {
  readonly initial: ReminderForm
  readonly onSave: (form: ReminderForm) => Promise<string | undefined>
  readonly onClose: () => void
}

/** Props of one reminder in the list. */
export interface ReminderRowProps {
  readonly reminder: Reminder
  readonly now: number
  readonly onToggle: () => void
  readonly onEdit: () => void
  readonly onDelete: () => void
}

/** What App hands the Profile for the reminder list. */
export type ReminderSource = Pick<RemindersProps, 'state' | 'actions'>

/** Whether a saved reminder can actually ring: the Smart Reminders switch and notification permission. */
export interface ReminderRingState {
  readonly masterOn: boolean
  readonly accessDenied: boolean
}

/** What the Reminders list needs: the state it reads and the actions it calls. */
export interface RemindersProps extends ReminderRingState {
  readonly state: Pick<AppStateStore, 'getSnapshot' | 'subscribe'>
  readonly actions: ReminderActions
  readonly now: number
}
