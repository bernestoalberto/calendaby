import { describe, expect, it } from 'vitest'
import type { Reminder } from '../domain/reminders.model'
import { blankForm, DENIED_MESSAGE, draftOf, formOf, isDone, MASTER_OFF_MESSAGE, reminderWarnings, repeatSummary, toggleDay } from './reminderDrafts'

const NOW = new Date('2026-12-04T10:00').getTime()

describe('reminderWarnings', () => {
  it('is empty when reminders can ring', () => {
    expect(reminderWarnings({ masterOn: true, accessDenied: false })).toEqual([])
  })
  it('names both reasons a reminder would stay silent', () => {
    expect(reminderWarnings({ masterOn: false, accessDenied: true })).toEqual([DENIED_MESSAGE, MASTER_OFF_MESSAGE])
  })
})
const base: Reminder = { slot: 2, text: 'Vitamin D', time: '08:30', repeat: { kind: 'daily' }, enabled: true }

describe('reminder drafts', () => {
  it('starts a blank form as a one-off today', () => {
    const form = blankForm(NOW)
    expect(form).toMatchObject({ text: '', kind: 'once', date: '2026-12-04', days: [], enabled: true })
    expect(form.slot).toBeUndefined()
  })

  it('round-trips each repeat kind', () => {
    const weekly: Reminder = { ...base, repeat: { kind: 'weekdays', days: [2, 4] } }
    const once: Reminder = { ...base, repeat: { kind: 'once', date: '2026-12-05' } }
    for (const r of [base, weekly, once]) expect(draftOf(formOf(r, NOW))).toEqual(r)
  })

  it('trims text and sorts days in the draft', () => {
    const form = { ...formOf(base, NOW), text: '  Pump  ', kind: 'weekdays' as const, days: [6, 2] }
    expect(draftOf(form)).toMatchObject({ text: 'Pump', repeat: { kind: 'weekdays', days: [2, 6] } })
  })

  it('summarises the repeat', () => {
    expect(repeatSummary(base)).toBe('Every day')
    expect(repeatSummary({ ...base, repeat: { kind: 'weekdays', days: [2, 6] } })).toBe('Mon, Fri')
    expect(repeatSummary({ ...base, repeat: { kind: 'once', date: '2026-12-05' } })).toBe('Once on 2026-12-05')
  })

  it('marks a fired one-off as done, never a repeating one', () => {
    expect(isDone({ ...base, repeat: { kind: 'once', date: '2026-12-03' } }, NOW)).toBe(true)
    expect(isDone({ ...base, repeat: { kind: 'once', date: '2026-12-05' } }, NOW)).toBe(false)
    expect(isDone(base, NOW)).toBe(false)
  })

  it('toggles a day on and off', () => {
    expect(toggleDay([2], 4)).toEqual([2, 4])
    expect(toggleDay([2, 4], 2)).toEqual([4])
  })
})
