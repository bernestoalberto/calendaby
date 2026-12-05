import { describe, expect, it } from 'vitest'
import { napForecast } from './analytics'
import { DEFAULT_AGE_NORMS, ageLabel, normFor } from './ageNorms'
import type { BabyEvent, DraftEvent } from './events'
import { outlook, quantile, tonight } from './outlook'
import { DEFAULT_SCHEDULE, type Schedule } from './schedule'

const at = (h: number, m = 0, day = 22) => new Date(2026, 9, day, h, m).getTime()
let n = 0
const ev = (e: DraftEvent): BabyEvent => ({ ...e, id: `o${n++}`, loggedBy: 'dad' })
const sleep = (a: number, b?: number) => [
  ev({ kind: 'sleep', at: a, phase: 'start' }),
  ...(b === undefined ? [] : [ev({ kind: 'sleep', at: b, phase: 'end' })]),
]
const feed = (t: number) => ev({ kind: 'feed', at: t, method: 'bottle', amountMl: 120 })
const norm16 = normFor(DEFAULT_AGE_NORMS, 16)

/** Three nights and days: up at 7, naps after 90 and 120 minutes awake, bed at 19:30, one night feed. */
function threeDays(): BabyEvent[] {
  return [19, 20, 21].flatMap((d) => [
    ...sleep(at(19, 30, d - 1), at(7, 0, d)),
    feed(at(2, 0, d)),
    ...sleep(at(8, 30, d), at(9, 30, d)),
    ...sleep(at(11, 30, d), at(12, 30, d)),
    ...[7, 10, 13, 16, 19].map((h) => feed(at(h, 0, d))),
  ])
}

describe('quantile', () => {
  it('interpolates between sorted values', () => {
    expect(quantile([40, 10, 30, 20], 0.5)).toBe(25)
    expect(quantile([10, 20, 30, 40, 50], 0.25)).toBe(20)
  })
})

describe('age norms', () => {
  it('finds the band for an age and labels it', () => {
    expect(normFor(DEFAULT_AGE_NORMS, 20)).toMatchObject({ wakeMinLow: 105, wakeMinHigh: 150 })
    expect(ageLabel(6)).toBe('6 weeks')
    expect(ageLabel(20)).toBe('4 months')
  })
})

describe('outlook', () => {
  it('uses the age norm when there is only one sleep logged', () => {
    const [nap] = outlook(sleep(at(8), at(9)), norm16, 16, at(9, 30), DEFAULT_SCHEDULE).items
    expect(nap).toMatchObject({ id: 'nap', basis: 'age', from: at(10, 15), to: at(11), note: 'Typical for 3 months' })
  })

  it('blends with the norm while own wake windows are few', () => {
    const events = [...sleep(at(7), at(8)), ...sleep(at(9, 30), at(10))]
    const [nap] = outlook(events, norm16, 16, at(10, 5), DEFAULT_SCHEDULE).items
    // One 90 minute window: middle of (90+75)/2 and (90+120)/2.
    expect(nap).toMatchObject({ basis: 'blend', from: at(11, 22, 22) + 30_000, to: at(11, 45) })
  })

  it('uses own wake windows for the same nap of the day', () => {
    const events = [...threeDays(), ...sleep(at(19, 30, 21), at(7)), feed(at(7)), ...sleep(at(8, 30), at(9, 30))]
    const items = outlook(events, norm16, 16, at(10), DEFAULT_SCHEDULE).items
    const nap = items.find((i) => i.id === 'nap')
    expect(nap).toMatchObject({ title: 'Nap 2', basis: 'own', from: at(11, 30), to: at(11, 30) })
    expect(items.find((i) => i.id === 'feed')).toMatchObject({ basis: 'own', from: at(10), to: at(10) })
    expect(items.map((i) => i.id)).toEqual(['feed', 'nap', 'bedtime'])
  })

  it('skips a nap the baby never takes and leaves the evening to bedtime', () => {
    const events = [...threeDays(), ...sleep(at(19, 30, 21), at(7)), ...sleep(at(8, 30), at(9, 30)), ...sleep(at(11, 30), at(12, 30))]
    expect(outlook(events, norm16, 16, at(13), DEFAULT_SCHEDULE).items.map((i) => i.id)).toEqual(['bedtime'])
  })

  it('shows the wake-up range during a nap and drops a stale nap', () => {
    const events = [...threeDays(), ...sleep(at(19, 30, 21), at(7)), ...sleep(at(8, 30))]
    expect(outlook(events, norm16, 16, at(9), DEFAULT_SCHEDULE).items[0]).toMatchObject({ id: 'wake', from: at(9, 30), to: at(9, 30) })
    expect(outlook(sleep(at(8), at(9)), norm16, 16, at(13), DEFAULT_SCHEDULE).items).toEqual([])
  })

  it('uses parent-set wake window with single time, basis set, and suppresses duplicate bedtime', () => {
    const custom: Schedule = { ...DEFAULT_SCHEDULE, wakeWindows: [100, 120, 140, 180], napLength: 75 }
    // First nap with no history
    const [first] = outlook(sleep(at(20, 0, 21), at(7, 0)), undefined, undefined, at(7, 30), custom).items
    expect(first).toMatchObject({ id: 'nap', title: 'First nap', from: at(8, 40), to: at(8, 40), basis: 'set', note: 'Your window' })

    // Open nap uses set napLength for wake item
    const [wake] = outlook(sleep(at(9, 0)), undefined, undefined, at(9, 20), custom).items
    expect(wake).toMatchObject({ id: 'wake', from: at(10, 15), to: at(10, 15), basis: 'set', note: 'Your window' })

    // Bedtime window with history suppresses duplicate historical bedtime item
    const events = [
      ...threeDays(),
      ...sleep(at(19, 30, 21), at(7)),
      ...sleep(at(8, 30), at(9, 30)),
      ...sleep(at(15, 30), at(16, 30)),
    ]
    const items = outlook(events, norm16, 16, at(17, 0), custom).items
    const bedtimes = items.filter((i) => i.id === 'bedtime')
    expect(bedtimes).toHaveLength(1)
    expect(bedtimes[0]).toMatchObject({ id: 'bedtime', title: 'Bedtime', from: at(19, 30), to: at(19, 30), basis: 'set', note: 'Your window' })
  })

  it('handles late nightStart wrap-around across midnight for bedtime history', () => {
    const late: Schedule = { ...DEFAULT_SCHEDULE, nightStartMin: 22 * 60 }
    const events = [19, 20, 21].flatMap((d) => [...sleep(at(0, 30, d + 1), at(8, 0, d + 1))])
    const items = outlook(events, undefined, undefined, at(18, 0, 22), late).items
    expect(items.find((i) => i.id === 'bedtime')).toMatchObject({ from: at(0, 30, 23), to: at(0, 30, 23) })
  })

  it('shifts bedtime cutoff by usual daytime nap length when napLength is unset and uses single-time bedtime advice', () => {
    const custom: Schedule = { ...DEFAULT_SCHEDULE, wakeWindows: [null, null, 120, 180], napLength: null }
    // Two 120m daytime naps -> usualNapMin = 120 -> cutoff = 19:00 - 120m = 17:00.
    // Woke at 15:00 + 120m = 17:00 >= 17:00 -> parent-set bedtime at 18:00.
    const events = [...sleep(at(8, 0), at(10, 0)), ...sleep(at(13, 0), at(15, 0))]
    const items = outlook(events, undefined, undefined, at(15, 30), custom).items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      id: 'bedtime',
      title: 'Bedtime',
      from: at(18, 0),
      to: at(18, 0),
      basis: 'set',
      advice: 'Start your bedtime routine 20–30 minutes before.',
    })
  })

})

describe('tonight', () => {
  it('needs two nights, then gives night feeds and the longest stretch', () => {
    expect(tonight(sleep(at(19, 30, 21), at(7)), at(17), DEFAULT_SCHEDULE)).toBeUndefined()
    const t = tonight([...threeDays(), ...sleep(at(19, 30, 21), at(7))], at(17), DEFAULT_SCHEDULE)
    expect(t).toMatchObject({ nights: 4, nightFeeds: 1, longestStretchMin: 690, bedtimeFrom: at(19, 30), bedtimeTo: at(19, 30) })
  })
})

describe('set windows at night and when due', () => {
  const set: Schedule = { ...DEFAULT_SCHEDULE, wakeWindows: [90, null, null, 240], napLength: 60 }
  const setItems = (a: number, b: number, now: number, s = set) =>
    outlook(sleep(a, b), undefined, undefined, now, s).items.filter((i) => i.basis === 'set')

  it('forecasts nothing from a set window after a night waking', () => {
    expect(setItems(at(0), at(2), at(2, 5))).toEqual([])
    expect(napForecast(sleep(at(0), at(2)), at(2, 5), set)).toBeUndefined()
    expect(setItems(at(21), at(23), at(23, 5))).toEqual([])
    expect(napForecast(sleep(at(21), at(23)), at(23, 5), set)).toBeUndefined()
  })

  it('keeps a bedtime a little after night start, up to four hours after it', () => {
    expect(setItems(at(15, 30), at(16, 30), at(16, 45))[0]).toMatchObject({ id: 'bedtime', from: at(20, 30) })
    expect(napForecast(sleep(at(15, 30), at(16, 30)), at(16, 45), set)?.nextNapAt).toBe(at(20, 30))
    const long: Schedule = { ...set, wakeWindows: [null, null, null, 420] }
    expect(setItems(at(15, 30), at(16, 30), at(16, 45), long)).toEqual([])
    expect(napForecast(sleep(at(15, 30), at(16, 30)), at(16, 45), long)).toBeUndefined()
  })

  it('keeps a due set item for one hour', () => {
    expect(setItems(at(6), at(8), at(10, 30))).toMatchObject([{ id: 'nap', from: at(9, 30) }])
    expect(setItems(at(6), at(8), at(10, 31))).toEqual([])
    const wake = (now: number) => outlook(sleep(at(9)), undefined, undefined, now, set).items.map((i) => i.id)
    expect(wake(at(10, 30))).toEqual(['wake'])
    expect(wake(at(11, 1))).toEqual([])
  })

  it('does not turn a late nap into bedtime when no bedtime window is set', () => {
    const [nap] = outlook(sleep(at(15, 30), at(16, 30)), norm16, 16, at(16, 45), DEFAULT_SCHEDULE).items
    expect(nap).toMatchObject({ id: 'nap', from: at(17, 45), to: at(18, 30) })
    const events = [...sleep(at(11), at(12)), ...sleep(at(13), at(14)), ...sleep(at(15), at(16)), ...sleep(at(17), at(17, 30))]
    expect(napForecast(events, at(17, 45), DEFAULT_SCHEDULE)?.kind).toBe('nap')
  })

  it('treats a waking from one hour before day start as an ordinary morning', () => {
    expect(setItems(at(0), at(6, 30), at(6, 35))).toMatchObject([{ id: 'nap', from: at(8) }])
    expect(napForecast(sleep(at(0), at(6, 30)), at(6, 35), set)?.nextNapAt).toBe(at(8))
    expect(napForecast(sleep(at(0), at(6)), at(6, 5), set)?.nextNapAt).toBe(at(7, 30))
    for (const woke of [at(5), at(2)]) {
      expect(setItems(at(0), woke, woke)).toEqual([])
      expect(napForecast(sleep(at(0), woke), woke, set)).toBeUndefined()
    }
  })

  it('uses napWindDownMin in nap advice and predictionMinSamples for own wake windows', () => {
    const [nap] = outlook(sleep(at(10), at(11)), norm16, 16, at(11, 5), DEFAULT_SCHEDULE, { napWindDownMin: 20, predictionMinSamples: 3 }).items
    expect(nap?.advice).toContain('20-minute wind-down')

    // With 2 samples of 60m first-nap wake windows: default minSamples=3 falls back to norm16 (75..120m); minSamples=2 uses own 60m.
    const twoDays = [
      ...sleep(at(6) - 48 * 3_600_000, at(7) - 48 * 3_600_000),
      ...sleep(at(8) - 48 * 3_600_000, at(9) - 48 * 3_600_000),
      ...sleep(at(6) - 24 * 3_600_000, at(7) - 24 * 3_600_000),
      ...sleep(at(8) - 24 * 3_600_000, at(9) - 24 * 3_600_000),
      ...sleep(at(6), at(7)),
    ]
    const with3 = outlook(twoDays, norm16, 16, at(7, 5), DEFAULT_SCHEDULE, { napWindDownMin: 15, predictionMinSamples: 3 }).items[0]
    const with2 = outlook(twoDays, norm16, 16, at(7, 5), DEFAULT_SCHEDULE, { napWindDownMin: 15, predictionMinSamples: 2 }).items[0]
    expect(with3?.basis).toBe('blend')
    expect(with2?.basis).toBe('own')
  })
})
