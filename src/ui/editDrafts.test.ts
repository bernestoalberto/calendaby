import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_FEED_MAX } from '../domain/feedMax'
import { editDrafts, editedSleep, editForm, sanitizeDecimalInput, sleepContext } from './editDrafts'

const NOW = 2_000_000_000
const ev = (e: Record<string, unknown>) => ({ id: 'a', at: 1000, loggedBy: 'dad', ...e }) as BabyEvent

/** Opening an entry and saving it untouched must write back what was there. */
function roundTrip(e: BabyEvent, unit: 'oz' | 'ml' = 'ml') {
  const { id: _id, loggedBy: _by, ...draft } = e
  expect(editDrafts([e], [e.at], editForm(e, unit), NOW, undefined, DEFAULT_FEED_MAX)).toEqual([{ id: 'a', draft }])
}

describe('editDrafts', () => {
  it('keeps every kind as it was when nothing is changed', () => {
    roundTrip(ev({ kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 120 }))
    roundTrip(ev({ kind: 'feed', method: 'breast', side: 'both', leftMin: 5, rightMin: 6 }))
    roundTrip(ev({ kind: 'diaper', contents: 'dirty', note: 'rash' }))
    roundTrip(ev({ kind: 'med', name: 'tylenol', doseMl: 2.5 }))
    roundTrip(ev({ kind: 'activity', type: 'tummy', durationMin: 5 }))
    roundTrip(ev({ kind: 'pump', amountMl: 90, side: 'left', durationMin: 15 }))
    roundTrip(ev({ kind: 'measure', weightG: 6200, lengthMm: 620 }))
    roundTrip(ev({ kind: 'vaccine', vaccineId: 'mmr', label: 'MMR', dose: 1, place: 'clinic', lot: 'A1' }))
    roundTrip(ev({ kind: 'note', note: 'fussy' }))
    roundTrip(ev({ kind: 'note', note: 'checkup went well', visit: { appointmentId: 'appt-1', title: 'Checkup' } }))
  })

  it('keeps the visit link when a visit note text is edited', () => {
    const e = ev({ kind: 'note', note: 'old', visit: { appointmentId: 'appt-1', title: 'Checkup' } })
    const edits = editDrafts([e], [e.at], { ...editForm(e, 'ml'), note: 'new text' }, NOW, undefined, DEFAULT_FEED_MAX)
    expect(typeof edits === 'string' ? edits : edits[0]?.draft).toMatchObject({ kind: 'note', note: 'new text', visit: { appointmentId: 'appt-1', title: 'Checkup' } })
  })

  it('saves an amount in the unit the form was opened with, even if the household unit changed since', () => {
    const e = ev({ kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 120 })
    const form = { ...editForm(e, 'oz'), amount: '4' }
    const [edit] = editDrafts([e], [e.at], form, NOW, undefined, DEFAULT_FEED_MAX) as { draft: { amountMl: number } }[]
    expect(edit.draft.amountMl).toBeCloseTo(4 * 29.5735, 1)
  })

  it('drops the amount from solids and the sides from a bottle', () => {
    const e = ev({ kind: 'feed', method: 'breast', side: 'left', leftMin: 5 })
    const edits = editDrafts([e], [e.at], { ...editForm(e, 'ml'), method: 'solids', amount: '30' }, NOW, undefined, DEFAULT_FEED_MAX)
    expect(edits).toEqual([{ id: 'a', draft: { kind: 'feed', at: 1000, method: 'solids' } }])
  })

  it('says why it cannot save', () => {
    const e = ev({ kind: 'diaper', contents: 'wet' })
    expect(editDrafts([e], [undefined], editForm(e, 'ml'), NOW, undefined, DEFAULT_FEED_MAX)).toBe('Enter a valid time')
    const med = ev({ kind: 'med', name: 'tylenol' })
    expect(typeof editDrafts([med], [med.at], { ...editForm(med, 'ml'), name: ' ' }, NOW, undefined, DEFAULT_FEED_MAX)).toBe('string')
  })

  it('rejects negative or out-of-range bottle feed amounts when editing', () => {
    const feed = ev({ kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 120 })
    expect(editDrafts([feed], [feed.at], { ...editForm(feed, 'oz'), amount: '-2' }, NOW, undefined, DEFAULT_FEED_MAX)).toBe('Bottle amount must be between 1 and 12 oz')
    expect(editDrafts([feed], [feed.at], { ...editForm(feed, 'oz'), amount: '13' }, NOW, undefined, DEFAULT_FEED_MAX)).toBe('Bottle amount must be between 1 and 12 oz')
    expect(editDrafts([feed], [feed.at], { ...editForm(feed, 'ml'), amount: '400' }, NOW, undefined, DEFAULT_FEED_MAX)).toBe('Bottle amount must be between 30 and 360 mL')
    expect(Array.isArray(editDrafts([feed], [feed.at], { ...editForm(feed, 'oz'), amount: '12' }, NOW, undefined, DEFAULT_FEED_MAX))).toBe(true)
  })

  it('still saves a note-only edit when the largest bottle was lowered below the logged amount', () => {
    const feed = ev({ kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 300 })
    const limit = { oz: 8, ml: 240 }
    const form = { ...editForm(feed, 'oz'), note: 'spit up' }
    expect(Array.isArray(editDrafts([feed], [feed.at], form, NOW, undefined, limit))).toBe(true)
    expect(editDrafts([feed], [feed.at], { ...form, amount: '11' }, NOW, undefined, limit)).toBe('Bottle amount must be between 1 and 8 oz')
  })

  it('strips non-numeric characters from feed amount input', () => {
    expect(sanitizeDecimalInput('-4.5oz')).toBe('4.5')
    expect(sanitizeDecimalInput('1.2.3abc')).toBe('1.23')
    expect(sanitizeDecimalInput('abc')).toBe('')
  })

  it('refuses a wake-up at or before its sleep', () => {
    const pair = [ev({ kind: 'sleep', phase: 'start' }), ev({ id: 'b', at: 5000, kind: 'sleep', phase: 'end' })]
    const form = editForm(pair[0], 'ml')
    expect(editDrafts(pair, [5000, 5000], form, NOW, undefined, DEFAULT_FEED_MAX)).toBe('The wake-up has to be after falling asleep')
    expect(editDrafts(pair, [1000, 5000], form, NOW, undefined, DEFAULT_FEED_MAX)).toHaveLength(2)
  })
})

describe('editDrafts on one half of a sleep', () => {
  const half = (phase: 'start' | 'end', at: number) => ev({ kind: 'sleep', phase, at })
  const save = (e: BabyEvent, at: number, partner?: Parameters<typeof editDrafts>[4]) => editDrafts([e], [at], editForm(e, 'ml'), NOW, partner, DEFAULT_FEED_MAX)

  it('refuses a wake-up at or before the start of its sleep', () => {
    const e = half('end', 5000)
    const partner = { phase: 'start', at: 3000 } as const
    expect(save(e, 3000, partner)).toBe('The wake-up has to be after falling asleep')
    expect(save(e, 4000, partner)).toHaveLength(1)
  })

  it('refuses a start at or after the end of its sleep, or in the future', () => {
    const e = half('start', 1000)
    const partner = { phase: 'end', at: 5000 } as const
    expect(save(e, 5000, partner)).toBe('The wake-up has to be after falling asleep')
    expect(save(e, NOW + 3_600_000, partner)).toBe('That time is in the future')
    expect(save(e, 4000, partner)).toHaveLength(1)
  })

  it('refuses a lone sleep entry in the future', () => {
    expect(save(half('start', 1000), NOW + 3_600_000)).toBe('That time is in the future')
    expect(save(half('end', 1000), NOW + 3_600_000)).toBe('That time is in the future')
  })
})

describe('sleepContext', () => {
  const half = (id: string, phase: 'start' | 'end', at: number) => ev({ id, kind: 'sleep', phase, at })

  it('matches the entry being edited, not another one at the same time', () => {
    const events = [half('s1', 'start', 1000), half('s2', 'start', 1000), half('e1', 'end', 5000), half('e2', 'end', 5000)]
    expect(sleepContext(events, events[0])).toEqual({ partner: undefined, running: false })
    expect(sleepContext(events, events[1])).toEqual({ partner: { phase: 'end', at: 5000 }, running: false })
    expect(sleepContext(events, events[2])).toEqual({ partner: { phase: 'start', at: 1000 }, running: false })
    expect(sleepContext(events, events[3])).toEqual({ partner: undefined, running: false })
  })

  it('marks only the last open start as running', () => {
    const events = [half('s1', 'start', 1000), half('s2', 'start', 1000)]
    expect(sleepContext(events, events[0]).running).toBe(false)
    expect(sleepContext(events, events[1]).running).toBe(true)
  })
})

describe('editedSleep', () => {
  const half = (phase: 'start' | 'end') => ev({ kind: 'sleep', phase })

  it('takes both ends from the sheet when it holds the pair', () => {
    expect(editedSleep([half('start'), half('end')], [2000, 3000], NOW)).toEqual({ start: 2000, end: 3000 })
  })

  it('takes the half that is not on the sheet from the partner', () => {
    expect(editedSleep([half('start')], [2000], NOW, { phase: 'end', at: 5000 })).toEqual({ start: 2000, end: 5000 })
    expect(editedSleep([half('end')], [5000], NOW, { phase: 'start', at: 2000 })).toEqual({ start: 2000, end: 5000 })
  })

  it('ends a running sleep now', () => {
    expect(editedSleep([half('start')], [2000], NOW, undefined, true)).toEqual({ start: 2000, end: NOW })
  })

  it('leaves the end open for a superseded start', () => {
    expect(editedSleep([half('start')], [2000], NOW)).toEqual({ start: 2000, end: undefined })
  })
})
