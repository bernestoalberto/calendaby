import type { FollowUp } from '../agents/remote.model'
import { REMINDER_TEXT_MAX } from '../domain/reminders'
import type { ReminderDraft } from '../state/reminders.model'
import type { FollowUpForm } from './followUpForm.model'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const SIGNED_OUT_ERROR = 'Sign in required'
const PAYWALL_ERROR = 'Subscription required'
const UNAVAILABLE_ERRORS: readonly string[] = ['Suggestions are not configured', 'Server returned 503', 'Could not check the subscription']

export const FOLLOW_UP_ERRORS = {
  signedOut: 'Sign in to get reminder suggestions.',
  paywall: 'Reminder suggestions come with a subscription.',
  unavailable: 'Suggestions are not available right now. Please try again later.',
  offline: 'You seem to be offline. Connect and try again.',
  generic: 'Could not get suggestions. Please try again.',
} as const

/** The editable form for one suggestion; a missing date or time stays empty for the parent to fill in. */
export function toFollowUpForm(f: FollowUp): FollowUpForm {
  return { text: f.text, date: f.date ?? '', time: f.time ?? '', repeat: f.repeat }
}

/** True once the form has what a reminder needs: text, a time, and a date for a one-off. */
export function isComplete(f: FollowUpForm): boolean {
  const text = f.text.trim()
  if (!text || text.length > REMINDER_TEXT_MAX || !TIME_PATTERN.test(f.time)) return false
  return f.repeat === 'daily' || DATE_PATTERN.test(f.date)
}

/** The reminder draft a complete form becomes, or undefined while something is missing. */
export function toReminderDraft(f: FollowUpForm): ReminderDraft | undefined {
  if (!isComplete(f)) return undefined
  const repeat = f.repeat === 'once' ? { kind: 'once' as const, date: f.date } : { kind: 'daily' as const }
  return { text: f.text.trim(), time: f.time, repeat, enabled: true }
}

/** True when a reminder with the same text, time and repeat was already added from these suggestions. */
export function isAlreadyAdded(f: FollowUpForm, added: readonly FollowUpForm[]): boolean {
  const text = f.text.trim()
  return added.some((a) => a.text.trim() === text && a.time === f.time && a.repeat === f.repeat)
}

/** A readable reason the suggestion request failed. A fetch TypeError means the phone could not reach the server. */
export function followUpErrorMessage(err: unknown): string {
  if (err instanceof TypeError) return FOLLOW_UP_ERRORS.offline
  if (!(err instanceof Error)) return FOLLOW_UP_ERRORS.generic
  if (err.message === SIGNED_OUT_ERROR) return FOLLOW_UP_ERRORS.signedOut
  if (err.message === PAYWALL_ERROR) return FOLLOW_UP_ERRORS.paywall
  if (UNAVAILABLE_ERRORS.includes(err.message)) return FOLLOW_UP_ERRORS.unavailable
  return FOLLOW_UP_ERRORS.generic
}
