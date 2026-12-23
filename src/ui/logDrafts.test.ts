import { describe, expect, it } from 'vitest'
import { EMPTY_MEASURE_TEXT } from '../domain/growth'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import { clearedForm, emptyForm, holdsAmount, logDrafts, logTimes, prefilledForm, toMinutes, type LogContext, type LogForm, type LogTab } from './logDrafts'

const NOW = 1_000_000_000
const context: LogContext = {
  unit: 'ml',
  at: NOW - 60_000,
  nursing: undefined,
  fellAt: undefined,
  wokeAt: undefined,
  now: NOW,
  vaccineTypes: [{ id: 'mmr', label: 'MMR' }],
  limits: DEFAULT_TIMING_CONFIG,
}
const form = (patch: Partial<LogForm> = {}): LogForm => ({ ...emptyForm('vitamin d', 'tummy'), ...patch })
const save = (tab: LogTab, patch: Partial<LogForm> = {}, over: Partial<LogContext> = {}) => logDrafts(tab, form(patch), { ...context, ...over })

describe('logDrafts', () => {
  it('has nothing to save until the form is filled in', () => {
    for (const tab of ['feed', 'breast', 'sleep', 'diaper', 'note', 'pump', 'growth', 'vaccine'] as const) expect(save(tab)).toEqual([])
    expect(save('med', { med: '  ' })).toEqual([])
    expect(save('activity', { activity: '' })).toEqual([])
  })

  it('puts the poop colour and consistency first in the note of a dirty diaper only', () => {
    const poop = { stoolColor: 'Yellow', stoolTexture: 'Seedy', tags: ['Rash'], note: 'big one' }
    expect(save('diaper', { ...poop, contents: 'dirty' })[0]).toMatchObject({ note: 'Yellow, Seedy, Rash. big one' })
    expect(save('diaper', { ...poop, contents: 'both' })[0]).toMatchObject({ note: 'Yellow, Seedy, Rash. big one' })
    expect(save('diaper', { stoolColor: 'Green', contents: 'dirty' })[0]).toMatchObject({ note: 'Green' })
    expect(save('diaper', { ...poop, contents: 'wet' })[0]).toMatchObject({ note: 'Rash. big one' })
  })

  it('saves nursing typed by hand at the chosen time, and prefers a running stopwatch', () => {
    expect(save('breast', { leftMin: '10', rightMin: '8' })[0]).toEqual({ kind: 'feed', at: NOW - 60_000, method: 'breast', side: 'both', durationMin: 18, leftMin: 10, rightMin: 8 })
    expect(save('breast', { rightMin: '7', note: 'sleepy' })[0]).toMatchObject({ side: 'right', durationMin: 7, leftMin: 0, rightMin: 7, note: 'sleepy' })
    expect(save('breast', { leftMin: '0', rightMin: ' ' })).toEqual([])
    const timed = { kind: 'feed', at: 1, method: 'breast', side: 'left', durationMin: 5, leftMin: 5, rightMin: 0 } as const
    expect(save('breast', { leftMin: '10' }, { nursing: timed })[0]).toMatchObject({ leftMin: 5, durationMin: 5 })
  })

  it('saves solids as a feed with what they tried, at any age', () => {
    expect(save('solids')).toEqual([])
    expect(save('solids', { note: ' mashed pear ' })).toEqual([{ kind: 'feed', at: NOW - 60_000, method: 'solids', note: 'mashed pear' }])
  })

  it('has nothing to save while the time cannot be read', () => {
    expect(save('diaper', { contents: 'wet' }, { at: undefined })).toEqual([])
  })

  it('puts tags before the note and converts ounces', () => {
    expect(save('feed', { amount: 4, tags: ['burped'], note: ' sleepy ' }, { unit: 'oz' })).toEqual([
      { kind: 'feed', at: NOW - 60_000, method: 'bottle', milk: 'breastmilk', amountMl: 118, note: 'burped. sleepy' },
    ])
  })

  it('saves the nursing feed at the chosen time', () => {
    const nursing = { kind: 'feed', at: 5, method: 'breast', durationMin: 10 } as const
    expect(save('breast', {}, { nursing })).toEqual([{ ...nursing, at: NOW - 60_000 }])
  })

  it('saves each of the other kinds', () => {
    expect(save('diaper', { contents: 'both' })[0]).toMatchObject({ kind: 'diaper', contents: 'both' })
    expect(save('med', { med: ' Vitamin D ', dose: '1' })[0]).toMatchObject({ kind: 'med', name: 'vitamin d', doseMl: 1 })
    expect(save('med', { dose: '90' })[0]).toMatchObject({ doseMl: undefined })
    expect(save('note', { note: 'rash' })[0]).toMatchObject({ kind: 'note', note: 'rash' })
    expect(save('activity', { minutes: '5' })[0]).toMatchObject({ kind: 'activity', type: 'tummy', durationMin: 5 })
    expect(save('pump', { pumpAmount: '90', pumpSide: 'left' })[0]).toMatchObject({ kind: 'pump', amountMl: 90, side: 'left' })
    expect(save('pump', { minutes: '15' })[0]).toMatchObject({ kind: 'pump', amountMl: undefined, durationMin: 15 })
    expect(save('growth', { growth: { ...EMPTY_MEASURE_TEXT, weight: '6.2' } })[0]).toMatchObject({ kind: 'measure', weightG: 6200 })
    expect(save('vaccine', { vaccine: 'mmr', vaccineDose: 2 })[0]).toMatchObject({ kind: 'vaccine', label: 'MMR', dose: 2 })
  })

  it('saves a past sleep only when it ends after it starts and not in the future', () => {
    expect(save('sleep', {}, { fellAt: NOW - 7200_000, wokeAt: NOW - 3600_000 })).toHaveLength(2)
    expect(save('sleep', {}, { fellAt: NOW - 3600_000, wokeAt: NOW - 7200_000 })).toEqual([])
    expect(save('sleep', {}, { fellAt: NOW - 3600_000, wokeAt: NOW + 3600_000 })).toEqual([])
  })

  it('reads untouched times as now, or as the stopwatch start', () => {
    const untouched = { when: null, fell: null, woke: null }
    expect(logTimes(untouched, undefined, NOW)).toEqual({ now: NOW, at: NOW, fellAt: undefined, wokeAt: NOW })
    expect(logTimes(untouched, NOW - 5000, NOW).at).toBe(NOW - 5000)
    expect(logTimes({ ...untouched, when: { ago: 5 } }, NOW - 5000, NOW).at).toBe(NOW - 300_000)
  })

  it('keeps what a parent repeats after clearing', () => {
    const cleared = clearedForm(form({ milk: 'formula', med: 'tylenol', note: 'x', amount: 3 }))
    expect(cleared).toMatchObject({ milk: 'formula', med: 'tylenol', activity: 'tummy', note: '', amount: null })
  })

  it('pre-fills predicted defaults and picks pump vs activity minutes by tab', () => {
    const defaults = {
      milk: 'formula' as const,
      amount: 4,
      med: 'tylenol',
      dose: '2.5',
      activity: 'bath',
      minutes: '10',
      pumpAmount: '3.5',
      pumpSide: 'left' as const,
      pumpMinutes: '15',
    }
    expect(prefilledForm(defaults, 'feed')).toMatchObject({ milk: 'formula', amount: 4, med: 'tylenol', dose: '2.5', activity: 'bath', minutes: '10' })
    expect(prefilledForm(defaults, 'activity', 'temperature').activity).toBe('temperature')
    expect(prefilledForm(defaults, 'pump')).toMatchObject({ pumpAmount: '3.5', pumpSide: 'left', minutes: '15' })
    expect(clearedForm(form(), defaults, 'pump').minutes).toBe('15')
  })

  it('reads whole positive minutes only', () => {
    expect([toMinutes(''), toMinutes('0'), toMinutes('abc'), toMinutes('4.6')]).toEqual([undefined, undefined, undefined, 5])
  })
})

describe('holdsAmount', () => {
  const blank = emptyForm('', '')
  it('is false for an empty form, so it follows a synced unit change', () => {
    expect(holdsAmount(blank)).toBe(false)
    expect(holdsAmount({ ...blank, note: 'fussy' })).toBe(false)
  })

  it('is true once a bottle, pump or growth amount is in, so the form keeps its own unit', () => {
    expect(holdsAmount({ ...blank, amount: 4 })).toBe(true)
    expect(holdsAmount({ ...blank, pumpAmount: '4' })).toBe(true)
    expect(holdsAmount({ ...blank, growth: { ...EMPTY_MEASURE_TEXT, weight: '12' } })).toBe(true)
  })
})
describe('a note with a photo', () => {
  it('keeps the photo id on the note and leaves it off when there is none', () => {
    const id = 'a'.repeat(32)
    expect(save('note', { note: 'rash', photo: id })[0]).toMatchObject({ kind: 'note', photo: id })
    expect(save('note', { note: 'rash' })[0]).not.toHaveProperty('photo')
  })
})
