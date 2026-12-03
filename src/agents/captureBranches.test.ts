import { describe, expect, it } from 'vitest'
import { parseLog, resolveTime } from './capture'
import { summarizeDay } from '../domain/summary'
import { parseSchedule } from '../domain/schedule'
import type { BabyEvent } from '../domain/events'

const now = new Date(2026, 5, 15, 16, 0)
const at = now.getTime()

describe('capture branches', () => {
  it('keeps the order and methods of everything in one clause', () => {
    expect(parseLog('pumped and nursed left, ate puree both', now).drafts.map((d) => d.kind)).toEqual(['pump', 'feed'])
    expect(parseLog('nursed left', now).drafts).toEqual([{ kind: 'feed', at, method: 'breast', side: 'left' }])
    expect(parseLog('ate puree left', now).drafts).toEqual([{ kind: 'feed', at, method: 'solids' }])
    expect(parseLog('woke from nap wet and poop gave tylenol 2.5 ml', now).drafts).toEqual([
      { kind: 'sleep', at, phase: 'end' },
      { kind: 'diaper', at, contents: 'both' },
      { kind: 'med', at, name: 'tylenol', doseMl: 2.5 },
    ])
  })

  it('reads pounds, ounces and inches', () => {
    expect(parseLog('8 lb 11 oz', now).drafts).toEqual([{ kind: 'measure', at, weightG: 3941 }])
    expect(parseLog('head 16 inches', now).drafts).toEqual([{ kind: 'measure', at, headMm: 406 }])
  })

  it('resolves 24h, am/pm and impossible clock times', () => {
    expect(resolveTime('at 15:30', now)).toBe(new Date(2026, 5, 15, 15, 30).getTime())
    expect(resolveTime('at 5pm', now)).toBe(new Date(2026, 5, 14, 17, 0).getTime())
    expect(resolveTime('at 12am', now)).toBe(new Date(2026, 5, 15, 0, 0).getTime())
    expect(resolveTime('at 25', now)).toBeUndefined()
    expect(resolveTime('2 hours ago', now)).toBe(at - 7_200_000)
  })

  it('totals each wake event kind', () => {
    const events = [
      { kind: 'activity', at, type: 'tummy', durationMin: 5 },
      { kind: 'activity', at, type: 'bath', durationMin: 9 },
      { kind: 'pump', at, amountMl: 60 },
      { kind: 'feed', at, method: 'bottle', amountMl: 90 },
      { kind: 'diaper', at, contents: 'both' },
      { kind: 'diaper', at, contents: 'dirty' },
    ].map((e, i) => ({ ...e, id: String(i) })) as BabyEvent[]
    expect(summarizeDay(events, now, parseSchedule({}))).toMatchObject({
      tummyMinutes: 5, pumpMl: 60, feeds: 1, feedMl: 90, changes: 2, wet: 1, dirty: 2,
    })
  })
})
