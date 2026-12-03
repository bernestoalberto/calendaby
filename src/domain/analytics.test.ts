import { describe, expect, it } from 'vitest'
import { dailyStats, napForecast } from './analytics'
import type { BabyEvent, DraftEvent } from './events'
import { DEFAULT_SCHEDULE, type Schedule } from './schedule'

const at = (h: number, m = 0, day = 22) => new Date(2026, 9, day, h, m).getTime()
let n = 0
const ev = (e: DraftEvent): BabyEvent => ({ ...e, id: `a${n++}`, loggedBy: 'dad' })
const sleep = (a: number, b: number) => [ev({ kind: 'sleep', at: a, phase: 'start' }), ev({ kind: 'sleep', at: b, phase: 'end' })]

describe('dailyStats', () => {
  it('splits night and day sleep and counts feeds and diapers per day', () => {
    const events = [
      ...sleep(at(20, 0, 21), at(6, 0)), // 4h of night on the 21st, 6h on the 22nd
      ...sleep(at(9), at(10, 30)),
      ev({ kind: 'feed', at: at(6, 10), method: 'bottle', amountMl: 120 }),
      ev({ kind: 'feed', at: at(11), method: 'breast', side: 'left' }),
      ev({ kind: 'diaper', at: at(11, 5), contents: 'both' }),
    ]
    const [prev, today] = dailyStats(events, 2, at(12), DEFAULT_SCHEDULE)
    expect(prev.nightMin).toBe(240)
    expect(today).toMatchObject({ nightMin: 360, dayMin: 90, naps: 1, feeds: 2, nursing: 1, bottles: 1, bottleMl: 120, wet: 1, dirty: 1 })
  })

  it('moves sleep between day and night when schedule boundaries change', () => {
    const events = [...sleep(at(18, 0), at(20, 0))]
    const [lateNight] = dailyStats(events, 1, at(21), { ...DEFAULT_SCHEDULE, nightStartMin: 20 * 60 })
    expect(lateNight).toMatchObject({ dayMin: 120, nightMin: 0, naps: 1 })
    const [earlyNight] = dailyStats(events, 1, at(21), { ...DEFAULT_SCHEDULE, nightStartMin: 18 * 60 })
    expect(earlyNight).toMatchObject({ dayMin: 0, nightMin: 120, naps: 0 })
  })
})

describe('napForecast', () => {
  it('needs a few wake windows first when no parent window is set', () => {
    expect(napForecast([...sleep(at(8), at(9)), ...sleep(at(11), at(12))], at(13), DEFAULT_SCHEDULE)).toBeUndefined()
  })

  it('averages recent wake windows and predicts the next nap', () => {
    const events = [
      ...sleep(at(7), at(8)),
      ...sleep(at(10), at(11)), // 2h awake
      ...sleep(at(13), at(14)), // 2h
      ...sleep(at(16, 30), at(17)), // 2.5h
    ]
    const f = napForecast(events, at(18), DEFAULT_SCHEDULE)
    expect(f?.wakeWindowMin).toBe(130)
    expect(f?.nextNapAt).toBe(at(17) + 130 * 60_000)
    expect(f?.basis).toBe('own')
  })

  it('predicts with no history when a parent wake window is set, and switches to bedtime near nightStart', () => {
    const custom: Schedule = { ...DEFAULT_SCHEDULE, wakeWindows: [90, 120, 150, 180], napLength: 60 }
    // Only one night sleep ended at 07:00 -> 0 day naps -> nap 1 window (90m)
    const morning = napForecast(sleep(at(20, 0, 21), at(7, 0)), at(7, 30), custom)
    expect(morning).toEqual({
      wakeWindowMin: 90,
      awakeSince: at(7, 0),
      nextNapAt: at(8, 30),
      basis: 'set',
      kind: 'nap',
    })
    // Woke at 16:30 after 2 naps -> 16:30 + 150m >= 18:00 cutoff -> bedtime window (180m)
    const evening = napForecast(
      [...sleep(at(8, 30), at(9, 30)), ...sleep(at(15, 30), at(16, 30))],
      at(17, 0),
      custom,
    )
    expect(evening).toEqual({
      wakeWindowMin: 180,
      awakeSince: at(16, 30),
      nextNapAt: at(19, 30),
      basis: 'set',
      kind: 'bedtime',
    })
  })

  it('shifts bedtime cutoff by usual daytime nap length when napLength is unset', () => {
    const custom: Schedule = { ...DEFAULT_SCHEDULE, wakeWindows: [null, null, 120, 180], napLength: null }
    // Two 120m daytime naps -> usualNapMin = 120 -> cutoff = 19:00 - 120m = 17:00.
    // Woke at 15:00 + 120m = 17:00 >= 17:00 -> bedtime (180m -> 18:00), not nap at 17:00.
    const events = [...sleep(at(8, 0), at(10, 0)), ...sleep(at(13, 0), at(15, 0))]
    expect(napForecast(events, at(15, 30), custom)).toEqual({
      wakeWindowMin: 180,
      awakeSince: at(15, 0),
      nextNapAt: at(18, 0),
      basis: 'set',
      kind: 'bedtime',
    })
  })
})
