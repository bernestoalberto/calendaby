import { describe, expect, it } from 'vitest'
import { activityDays, trackerDays } from './activity'
import type { BabyEvent, DraftEvent } from './events'

const at = (h: number, m = 0, day = 22) => new Date(2026, 9, day, h, m).getTime()
let n = 0
const ev = (e: DraftEvent): BabyEvent => ({ ...e, id: `e${n++}`, loggedBy: 'dad' })

describe('activityDays', () => {
  it('totals minutes and sessions per type for each of the last days, oldest first', () => {
    const events = [
      ev({ kind: 'activity', at: at(8, 0, 21), type: 'tummy', durationMin: 10 }),
      ev({ kind: 'activity', at: at(8), type: 'tummy', durationMin: 6 }),
      ev({ kind: 'activity', at: at(14), type: 'tummy', durationMin: 3 }),
      ev({ kind: 'activity', at: at(15), type: 'bath', durationMin: 15 }),
      ev({ kind: 'activity', at: at(16), type: 'indoor' }),
      ev({ kind: 'pump', at: at(9), amountMl: 100, durationMin: 20 }),
      ev({ kind: 'feed', at: at(9), method: 'bottle', amountMl: 90 }),
    ]
    const [yesterday, today] = activityDays(events, 2, at(18))
    expect(yesterday).toMatchObject({ totalMin: 10, sessions: 1, byType: { tummy: 10 } })
    expect(today).toMatchObject({ totalMin: 24, sessions: 4, byType: { tummy: 9, bath: 15, indoor: 0 } })
  })

  it('returns empty days when nothing was logged', () => {
    expect(activityDays([], 3, at(12)).map((d) => [d.totalMin, d.sessions])).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
    ])
  })
})

describe('trackerDays', () => {
  it('aggregates minutes, count, done, and latest number per day', () => {
    const events: BabyEvent[] = [
      ev({ kind: 'activity', at: at(9), type: 'tummy', durationMin: 5 }),
      ev({ kind: 'activity', at: at(15), type: 'tummy', durationMin: 10 }),
      ev({ kind: 'track', at: at(10), trackerId: 'books', label: 'Books', measure: 'count', value: 1 }),
      ev({ kind: 'track', at: at(18), trackerId: 'books', label: 'Books', measure: 'count', value: 2 }),
      ev({ kind: 'track', at: at(8), trackerId: 'vitd', label: 'Vitamin D', measure: 'done', value: 1 }),
      ev({ kind: 'track', at: at(20), trackerId: 'vitd', label: 'Vitamin D', measure: 'done', value: 1 }),
      ev({ kind: 'track', at: at(9), trackerId: 'temp', label: 'Temp', measure: 'number', value: 98.4, unit: '°F' }),
      ev({ kind: 'track', at: at(17), trackerId: 'temp', label: 'Temp', measure: 'number', value: 99.1, unit: '°F' }),
    ]

    expect(trackerDays(events, { id: 'tummy', measure: 'minutes', unit: '' }, 1, at(21))[0]).toMatchObject({ value: 15, count: 2, unit: 'min' })
    expect(trackerDays(events, { id: 'books', measure: 'count', unit: '' }, 1, at(21))[0]).toMatchObject({ value: 3, count: 2 })
    expect(trackerDays(events, { id: 'vitd', measure: 'done', unit: '' }, 1, at(21))[0]).toMatchObject({ value: 1, count: 2 })
    expect(trackerDays(events, { id: 'temp', measure: 'number', unit: '°F' }, 1, at(21))[0]).toMatchObject({ value: 99.1, count: 2, unit: '°F' })
  })

  it('respects exact local midnight day boundaries', () => {
    const d1End = new Date(2026, 9, 21, 23, 59, 59, 999).getTime()
    const d2Start = new Date(2026, 9, 22, 0, 0, 0, 0).getTime()
    const events: BabyEvent[] = [
      ev({ kind: 'track', at: d1End, trackerId: 'books', label: 'Books', measure: 'count', value: 2 }),
      ev({ kind: 'track', at: d2Start, trackerId: 'books', label: 'Books', measure: 'count', value: 4 }),
    ]
    const [day1, day2] = trackerDays(events, { id: 'books', measure: 'count', unit: '' }, 2, at(12, 0, 22))
    expect(day1.value).toBe(2)
    expect(day2.value).toBe(4)
  })

  it('groups events accurately across spring-forward and fall-back DST transitions', () => {
    // March 8, 2026 (US spring-forward) and Nov 1, 2026 (US fall-back)
    const springEve = new Date(2026, 2, 7, 23, 30).getTime()
    const springDay = new Date(2026, 2, 8, 22, 0).getTime()
    const fallEve = new Date(2026, 9, 31, 23, 30).getTime()
    const fallDay = new Date(2026, 10, 1, 22, 0).getTime()
    const events: BabyEvent[] = [
      ev({ kind: 'track', at: springEve, trackerId: 'books', label: 'Books', measure: 'count', value: 1 }),
      ev({ kind: 'track', at: springDay, trackerId: 'books', label: 'Books', measure: 'count', value: 3 }),
      ev({ kind: 'track', at: fallEve, trackerId: 'books', label: 'Books', measure: 'count', value: 2 }),
      ev({ kind: 'track', at: fallDay, trackerId: 'books', label: 'Books', measure: 'count', value: 5 }),
    ]
    const spring = trackerDays(events, { id: 'books', measure: 'count', unit: '' }, 2, springDay)
    expect(spring.map((d) => d.value)).toEqual([1, 3])
    const fall = trackerDays(events, { id: 'books', measure: 'count', unit: '' }, 2, fallDay)
    expect(fall.map((d) => d.value)).toEqual([2, 5])
  })

  it('preserves per-day units when a tracker unit changes over time', () => {
    const day1 = at(10, 0, 21)
    const day2 = at(10, 0, 22)
    const events: BabyEvent[] = [
      ev({ kind: 'track', at: day1, trackerId: 'temp', label: 'Temp', measure: 'number', value: 98.6, unit: '°F' }),
      ev({ kind: 'track', at: day2, trackerId: 'temp', label: 'Temp', measure: 'number', value: 37.1, unit: '°C' }),
    ]
    const [d1, d2, d3] = trackerDays(events, { id: 'temp', measure: 'number', unit: '°C' }, 3, at(12, 0, 23))
    expect(d1).toMatchObject({ value: 98.6, unit: '°F' })
    expect(d2).toMatchObject({ value: 37.1, unit: '°C' })
    expect(d3).toMatchObject({ value: 0, count: 0, unit: '°C' })
  })
})
