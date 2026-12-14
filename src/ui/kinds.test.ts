import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { eventDetail, eventHeading, eventTitle } from './kinds'

const at = { id: 'a', at: 1, loggedBy: 'dad' }
const ev = (e: Record<string, unknown>) => ({ ...at, ...e }) as BabyEvent

describe('custom tracker names', () => {
  const entry = ev({ kind: 'track', trackerId: 'tummy', label: 'Old name', measure: 'done', value: 1 })
  const trackers = [{ id: 'tummy', label: 'Tummy time' }]

  it('uses the current tracker definition name for heading and title', () => {
    expect(eventHeading(entry, undefined, trackers)).toBe('Tummy time')
    expect(eventTitle(entry, 'ml', undefined, trackers)).toBe('Tummy time · Done')
  })

  it('falls back to the saved label when the tracker has not synced', () => {
    expect(eventHeading(entry, undefined, [])).toBe('Old name')
    expect(eventTitle(entry, 'ml', undefined, [])).toBe('Old name · Done')
  })
})

describe('event wording', () => {
  it('titles a feed by method, then duration, side or amount', () => {
    expect(eventTitle(ev({ kind: 'feed', method: 'breast', durationMin: 12, side: 'left' }))).toBe('Nursing · 12m')
    expect(eventTitle(ev({ kind: 'feed', method: 'breast', side: 'left' }))).toBe('Nursing, left')
    expect(eventTitle(ev({ kind: 'feed', method: 'solids' }))).toBe('Solids')
    expect(eventTitle(ev({ kind: 'feed', method: 'bottle' }))).toBe('Bottle')
  })

  it('titles the other kinds', () => {
    expect(eventTitle(ev({ kind: 'sleep', phase: 'start' }))).toBe('Fell asleep')
    expect(eventTitle(ev({ kind: 'diaper', contents: 'both' }))).toBe('Diaper · wet + dirty')
    expect(eventTitle(ev({ kind: 'med', name: 'vitamin d', doseMl: 1 }))).toBe('Vitamin D · 1 ml')
    expect(eventTitle(ev({ kind: 'vaccine', label: 'MMR', dose: 2 }))).toBe('MMR · dose 2')
  })

  it('adds the optional suffix only when the value is present', () => {
    expect(eventTitle(ev({ kind: 'vaccine', label: 'MMR' }))).toBe('MMR')
    expect(eventTitle(ev({ kind: 'med', name: 'vitamin d' }))).toBe('Vitamin D')
    expect(eventTitle(ev({ kind: 'feed', method: 'breast' }))).toBe('Nursing')
    expect(eventTitle(ev({ kind: 'track', trackerId: 'none', label: 'Temp', measure: 'value', value: 37, unit: 'C' }))).toBe('Temp · 37 C')
    expect(eventTitle(ev({ kind: 'track', trackerId: 'none', label: 'Temp', measure: 'value', value: 37 }))).toBe('Temp · 37')
    expect(eventDetail(ev({ kind: 'track', trackerId: 'none', label: 'Temp', measure: 'value', value: 37, unit: 'C' }), 'ml')).toBe('37 C')
    expect(eventDetail(ev({ kind: 'track', trackerId: 'none', label: 'Temp', measure: 'value', value: 37 }), 'ml')).toBe('37')
  })

  it('names the heading for each feed method', () => {
    expect(eventHeading(ev({ kind: 'feed', method: 'breast' }))).toBe('Nursing Feed')
    expect(eventHeading(ev({ kind: 'feed', method: 'bottle' }))).toBe('Bottle Feed')
    expect(eventHeading(ev({ kind: 'pump' }))).toBe('Pumping')
  })

  it('details a feed, a diaper and an empty pump', () => {
    expect(eventDetail(ev({ kind: 'feed', method: 'bottle', milk: 'formula' }), 'ml')).toBe('Formula')
    expect(eventDetail(ev({ kind: 'feed', method: 'breast', durationMin: 9 }), 'ml')).toBe('Total duration: 9 mins')
    expect(eventDetail(ev({ kind: 'diaper', contents: 'both' }), 'ml')).toBe('Wet & Dirty')
    expect(eventDetail(ev({ kind: 'pump' }), 'ml')).toBe('Logged')
    expect(eventDetail(ev({ kind: 'sleep', phase: 'end' }), 'ml')).toBe('')
  })
})
