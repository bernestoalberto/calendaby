import { describe, expect, it } from 'vitest'
import { followUpErrorMessage, isAlreadyAdded, isComplete, toFollowUpForm, toReminderDraft, FOLLOW_UP_ERRORS } from './followUpForm'

const ONCE = { text: 'Book 6-month check', date: '2026-12-20', time: '09:30', repeat: 'once' } as const

describe('isAlreadyAdded', () => {
  it('matches an added reminder with the same text, time and repeat', () => {
    expect(isAlreadyAdded(ONCE, [{ ...ONCE, text: ' Book 6-month check ' }])).toBe(true)
  })
  it.each([
    ['text', { ...ONCE, text: 'Book 9-month check' }],
    ['time', { ...ONCE, time: '10:00' }],
    ['repeat', { ...ONCE, repeat: 'daily' as const }],
  ])('does not match when the %s differs', (_, other) => {
    expect(isAlreadyAdded(ONCE, [other])).toBe(false)
  })
  it('matches nothing when none were added', () => {
    expect(isAlreadyAdded(ONCE, [])).toBe(false)
  })
})

describe('toFollowUpForm', () => {
  it('leaves a missing date and time empty instead of guessing', () => {
    expect(toFollowUpForm({ text: 'Iron drops', repeat: 'daily' })).toEqual({ text: 'Iron drops', date: '', time: '', repeat: 'daily' })
  })
  it('keeps a stated date and time', () => {
    expect(toFollowUpForm(ONCE)).toEqual(ONCE)
  })
})

describe('isComplete', () => {
  it('needs a date and time for a one-off', () => {
    expect(isComplete(ONCE)).toBe(true)
    expect(isComplete({ ...ONCE, date: '' })).toBe(false)
    expect(isComplete({ ...ONCE, time: '' })).toBe(false)
  })
  it('needs only a time for a daily reminder', () => {
    expect(isComplete({ ...ONCE, repeat: 'daily', date: '' })).toBe(true)
    expect(isComplete({ ...ONCE, repeat: 'daily', time: '' })).toBe(false)
  })
  it('needs text within the reminder limit', () => {
    expect(isComplete({ ...ONCE, text: '   ' })).toBe(false)
    expect(isComplete({ ...ONCE, text: 'x'.repeat(81) })).toBe(false)
  })
  it('rejects a malformed date or time', () => {
    expect(isComplete({ ...ONCE, time: '9:30' })).toBe(false)
    expect(isComplete({ ...ONCE, date: '2026-12' })).toBe(false)
  })
})

describe('toReminderDraft', () => {
  it('builds an enabled one-off with trimmed text', () => {
    expect(toReminderDraft({ ...ONCE, text: '  Book 6-month check ' })).toEqual({
      text: 'Book 6-month check',
      time: '09:30',
      repeat: { kind: 'once', date: '2026-12-20' },
      enabled: true,
    })
  })
  it('builds a daily reminder without a date', () => {
    expect(toReminderDraft({ ...ONCE, repeat: 'daily', date: '' })?.repeat).toEqual({ kind: 'daily' })
  })
  it('returns nothing while incomplete', () => {
    expect(toReminderDraft({ ...ONCE, time: '' })).toBeUndefined()
  })
})

describe('followUpErrorMessage', () => {
  it('explains signed out, paywall and outage', () => {
    expect(followUpErrorMessage(new Error('Sign in required'))).toBe(FOLLOW_UP_ERRORS.signedOut)
    expect(followUpErrorMessage(new Error('Subscription required'))).toBe(FOLLOW_UP_ERRORS.paywall)
    expect(followUpErrorMessage(new Error('Suggestions are not configured'))).toBe(FOLLOW_UP_ERRORS.unavailable)
    expect(followUpErrorMessage(new Error('Server returned 503'))).toBe(FOLLOW_UP_ERRORS.unavailable)
  })
  it('treats a failed fetch as offline', () => {
    expect(followUpErrorMessage(new TypeError('Failed to fetch'))).toBe(FOLLOW_UP_ERRORS.offline)
  })
  it('falls back to a generic message', () => {
    expect(followUpErrorMessage('boom')).toBe(FOLLOW_UP_ERRORS.generic)
  })
})
