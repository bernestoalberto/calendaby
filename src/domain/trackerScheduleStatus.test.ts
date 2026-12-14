import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import type { ScheduleWindow, TrackerOccurrence } from './trackerSchedulePlan.model'
import { classifyOccurrences, nextStatusBoundary, statusChangeInstants } from './trackerScheduleStatus'

const MIN = 60_000
const HOUR = 60 * MIN
const GRACE_MIN = 60
const CONFIG = { graceMin: GRACE_MIN }
const GRACE = GRACE_MIN * MIN
const DAY0 = Date.UTC(2026, 5, 10)
const WINDOW: ScheduleWindow = { startMs: DAY0, endMs: DAY0 + 24 * HOUR }
const T8 = DAY0 + 8 * HOUR
const T9 = DAY0 + 9 * HOUR
const T12 = DAY0 + 12 * HOUR

const occ = (at: number, opts: { skipped?: boolean; childId?: string } = {}): TrackerOccurrence => {
  const minute = Math.round((at - DAY0) / MIN)
  const childId = opts.childId ?? 'default'
  return { key: `vitd:${childId}:${minute}`, trackerId: 'vitd', childId, at, minute, skipped: opts.skipped ?? false }
}

const entry = (id: string, at: number, childId?: string): BabyEvent => ({
  id, at, loggedBy: 'Dad', kind: 'track', trackerId: 'vitd', label: 'Vitamin D', measure: 'done', value: 1, ...(childId ? { childId } : {}),
})

const statuses = (occs: readonly TrackerOccurrence[], events: readonly BabyEvent[], now: number, config = CONFIG) =>
  classifyOccurrences(occs, events, now, config, WINDOW).map((c) => c.status)

describe('classifyOccurrences', () => {
  it('is upcoming before the time, due from the time until grace ends, then missed', () => {
    const a = occ(T8)
    expect(statuses([a], [], T8 - 1)).toEqual(['upcoming'])
    expect(statuses([a], [], T8)).toEqual(['due'])
    expect(statuses([a], [], T8 + GRACE)).toEqual(['due'])
    expect(statuses([a], [], T8 + GRACE + 1)).toEqual(['missed'])
  })

  it('with grace 0 is due only at the exact time', () => {
    const a = occ(T8)
    expect(statuses([a], [], T8, { graceMin: 0 })).toEqual(['due'])
    expect(statuses([a], [], T8 + 1, { graceMin: 0 })).toEqual(['missed'])
  })

  it('is done with the matched entry id, even before the time when logged in the lead window', () => {
    const [out] = classifyOccurrences([occ(T8)], [entry('e', T8 - 30 * MIN)], T8 - 10 * MIN, CONFIG, WINDOW)
    expect(out).toMatchObject({ status: 'done', entryId: 'e' })
  })

  it('counts a late entry within grace as done', () => {
    expect(statuses([occ(T8)], [entry('e', T8 + 30 * MIN)], T8 + 2 * HOUR)).toEqual(['done'])
  })

  it('turns a missed time done when a late entry before the next time is logged', () => {
    const occs = [occ(T8), occ(T12)]
    const now = T8 + 2 * HOUR
    expect(statuses(occs, [], now)).toEqual(['missed', 'upcoming'])
    expect(statuses(occs, [entry('late', T8 + GRACE + 1)], now)).toEqual(['done', 'upcoming'])
  })

  it('counts a future-dated entry as done', () => {
    expect(statuses([occ(T8)], [entry('e', T8 + 10 * MIN)], T8 - HOUR)).toEqual(['done'])
  })

  it('lets skipped beat missed and leaves its entry free for a neighbour', () => {
    expect(statuses([occ(T8, { skipped: true })], [], T12)).toEqual(['skipped'])
    const out = classifyOccurrences([occ(T8), occ(T8 + 30 * MIN, { skipped: true })], [entry('e', T8 + 5 * MIN)], T12, CONFIG, WINDOW)
    expect(out.map((c) => c.status)).toEqual(['done', 'skipped'])
    expect(out[1].entryId).toBeUndefined()
  })

  it('gives an 08:50 entry to the missed 08:00, not 09:00', () => {
    expect(statuses([occ(T8), occ(T9)], [entry('e', T8 + 50 * MIN)], T9 + 2 * HOUR)).toEqual(['done', 'missed'])
  })

  it("ignores another child's entries and counts entries without a child for the default child", () => {
    expect(statuses([occ(T8)], [entry('e', T8, 'other')], T12)).toEqual(['missed'])
    expect(statuses([occ(T8)], [entry('e', T8)], T12)).toEqual(['done'])
    expect(statuses([occ(T8, { childId: 'other' })], [entry('e', T8, 'other')], T12)).toEqual(['done'])
  })

  it('keeps input order and length, does not change its inputs, and ignores event order', () => {
    const occs = [occ(T12), occ(T8)]
    const events = [entry('b', T12), entry('a', T8)]
    const copies = structuredClone([occs, events])
    const out = classifyOccurrences(occs, events, T12 + 2 * HOUR, CONFIG, WINDOW)
    expect(out.map((c) => c.key)).toEqual(occs.map((o) => o.key))
    expect(out.map((c) => c.entryId)).toEqual(['b', 'a'])
    expect([occs, events]).toEqual(copies)
    expect(classifyOccurrences(occs, [...events].reverse(), T12 + 2 * HOUR, CONFIG, WINDOW)).toEqual(out)
  })
})

describe('status boundaries', () => {
  const statusAt = (o: TrackerOccurrence, events: readonly BabyEvent[], now: number) =>
    classifyOccurrences([o], events, now, CONFIG, WINDOW)[0].status

  it('names the instants where an open time changes status', () => {
    expect(statusChangeInstants(occ(T8), GRACE)).toEqual([T8, T8 + GRACE + 1])
  })

  it('stays in step with the status: constant between boundaries, changing exactly at each', () => {
    const o = occ(T8)
    const boundaries = statusChangeInstants(o, GRACE)
    const interval = (now: number) => boundaries.filter((b) => b <= now).length
    // 1 ms steps around each boundary plus points deep inside each interval; a full 1 ms sweep of an hour is too slow.
    const nows = [T8 - HOUR, T8 + GRACE / 2, T8 + GRACE + HOUR, ...boundaries.flatMap((b) => [b - 2, b - 1, b, b + 1, b + 2])]
    const statusOfInterval = new Map<number, string>()
    for (const now of nows) {
      const status = statusAt(o, [], now)
      expect(statusOfInterval.get(interval(now)) ?? status).toBe(status)
      statusOfInterval.set(interval(now), status)
    }
    expect(new Set(statusOfInterval.values()).size).toBe(boundaries.length + 1)
  })

  it('never changes a done or skipped time', () => {
    const skipped = occ(T8, { skipped: true })
    const done = [entry('e', T8)]
    for (const now of [T8 - HOUR, T8 - 1, T8, T8 + 1, T8 + GRACE, T8 + GRACE + 1, T8 + GRACE + HOUR]) {
      expect(statusAt(skipped, [], now)).toBe('skipped')
      expect(statusAt(occ(T8), done, now)).toBe('done')
    }
  })

  it('finds the next boundary after now among open times, else the window end', () => {
    const classified = classifyOccurrences([occ(T8), occ(T12)], [], T8 + 10 * MIN, CONFIG, WINDOW)
    expect(nextStatusBoundary(classified, T8 + 10 * MIN, GRACE_MIN, WINDOW.endMs)).toBe(T8 + GRACE + 1)
    expect(nextStatusBoundary(classified, T8 + GRACE + 1, GRACE_MIN, WINDOW.endMs)).toBe(T12)
    expect(nextStatusBoundary(classified, T12 + GRACE + 1, GRACE_MIN, WINDOW.endMs)).toBe(WINDOW.endMs)
  })

  it('ignores done and skipped times when finding the next boundary', () => {
    const classified = classifyOccurrences([occ(T8), occ(T12, { skipped: true })], [entry('e', T8)], T8 - HOUR, CONFIG, WINDOW)
    expect(nextStatusBoundary(classified, T8 - HOUR, GRACE_MIN, WINDOW.endMs)).toBe(WINDOW.endMs)
  })
})

describe('entry shapes', () => {
  it('counts both a track entry and a minutes activity at the scheduled time as done', () => {
    const tummy: TrackerOccurrence = { key: 'tummy:default:480', trackerId: 'tummy', childId: 'default', at: T8, minute: 480, skipped: false }
    const activity: BabyEvent = { id: 'act', at: T8, loggedBy: 'Dad', kind: 'activity', type: 'tummy', durationMin: 10 }
    const out = classifyOccurrences([occ(T8), tummy], [entry('trk', T8), activity], T12, CONFIG, WINDOW)
    expect(out.map((c) => [c.status, c.entryId])).toEqual([['done', 'trk'], ['done', 'act']])
  })
})
