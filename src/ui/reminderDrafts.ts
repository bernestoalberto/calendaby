import type { Reminder } from '../domain/reminders.model'
import type { ReminderDraft } from '../state/reminders.model'
import type { ReminderForm, ReminderRingState, WeekdayOption } from './reminderDrafts.model'

/** Why a saved reminder would stay silent, as lines to show next to it; empty when it can ring. */
export function reminderWarnings({ masterOn, accessDenied }: ReminderRingState): string[] {
  return [...(accessDenied ? [DENIED_MESSAGE] : []), ...(masterOn ? [] : [MASTER_OFF_MESSAGE])]
}

/** Weekdays numbered like java.util.Calendar.DAY_OF_WEEK: 1 = Sunday .. 7 = Saturday. */
export const WEEKDAYS: readonly WeekdayOption[] = [
  { day: 1, label: 'Sun' },
  { day: 2, label: 'Mon' },
  { day: 3, label: 'Tue' },
  { day: 4, label: 'Wed' },
  { day: 5, label: 'Thu' },
  { day: 6, label: 'Fri' },
  { day: 7, label: 'Sat' },
]
export const DENIED_MESSAGE = 'Allow notifications in your device or browser settings to turn this on.'
export const MASTER_OFF_MESSAGE = 'Your reminders ring only when Smart Reminders is on.'
const DEFAULT_TIME = '09:00'
const DAILY_SUMMARY = 'Every day'
const ONCE_PREFIX = 'Once on '
const DAY_SEPARATOR = ', '
const DATE_PAD = 2

const pad = (n: number): string => String(n).padStart(DATE_PAD, '0')

/** The local YYYY-MM-DD of an instant. */
function localDate(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** A new reminder's form: a one-off today, switched on. */
export function blankForm(now: number): ReminderForm {
  return { text: '', time: DEFAULT_TIME, kind: 'once', date: localDate(now), days: [], enabled: true }
}

/** The form for editing a stored reminder; unused repeat fields get sensible defaults. */
export function formOf(r: Reminder, now: number): ReminderForm {
  const { repeat } = r
  return {
    slot: r.slot,
    text: r.text,
    time: r.time,
    kind: repeat.kind,
    date: repeat.kind === 'once' ? repeat.date : localDate(now),
    days: repeat.kind === 'weekdays' ? repeat.days : [],
    enabled: r.enabled,
  }
}

function repeatOf(form: ReminderForm): Reminder['repeat'] {
  if (form.kind === 'once') return { kind: 'once', date: form.date }
  if (form.kind === 'daily') return { kind: 'daily' }
  // Copy then sort, not toSorted: iOS 15 WebViews lack it.
  return { kind: 'weekdays', days: [...form.days].sort((a, b) => a - b) }
}

/** What the form hands to the save action. */
export function draftOf(form: ReminderForm): ReminderDraft {
  const draft: ReminderDraft = { text: form.text.trim(), time: form.time, repeat: repeatOf(form), enabled: form.enabled }
  return form.slot === undefined ? draft : { slot: form.slot, ...draft }
}

const dayLabel = (day: number): string => WEEKDAYS.find((w) => w.day === day)?.label ?? String(day)

/** A short line saying when the reminder repeats. */
export function repeatSummary(r: Reminder): string {
  const { repeat } = r
  if (repeat.kind === 'once') return ONCE_PREFIX + repeat.date
  if (repeat.kind === 'daily') return DAILY_SUMMARY
  return repeat.days.map(dayLabel).join(DAY_SEPARATOR)
}

/** A one-off whose moment has passed has already rung. */
export function isDone(r: Reminder, now: number): boolean {
  return r.repeat.kind === 'once' && new Date(`${r.repeat.date}T${r.time}`).getTime() <= now
}

/** The days with `day` added, or removed when it was already chosen. */
export function toggleDay(days: readonly number[], day: number): number[] {
  return days.includes(day) ? days.filter((d) => d !== day) : [...days, day]
}
