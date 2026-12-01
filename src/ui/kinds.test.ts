import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { eventDetail, eventHeading, eventTitle } from './kinds'

const at = { id: 'a', at: 1, loggedBy: 'dad' }
const ev = (e: Record<string, unknown>) => ({ ...at, ...e }) as BabyEvent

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
