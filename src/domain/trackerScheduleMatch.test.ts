import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import type { ScheduleWindow, TrackerOccurrence } from './trackerSchedulePlan.model'
import { FUTURE_ENTRY_TOLERANCE_MIN, isTrackerEntry, matchOccurrences } from './trackerScheduleMatch'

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

const occ = (trackerId: string, at: number, skipped = false): TrackerOccurrence => {
  const minute = Math.round((at - DAY0) / MIN)
  return { key: `${trackerId}:default:${minute}`, trackerId, childId: 'default', at, minute, skipped }
}

const track = (id: string, at: number, trackerId = 'vitd'): BabyEvent => ({
  id, at, loggedBy: 'Dad', kind: 'track', trackerId, label: 'Vitamin D', measure: 'done', value: 1,
})

const activity = (id: string, at: number, type: string): BabyEvent => ({ id, at, loggedBy: 'Dad', kind: 'activity', type })

const run = (occs: readonly TrackerOccurrence[], events: readonly BabyEvent[], config = CONFIG) =>
  Object.fromEntries(matchOccurrences(occs, events, config, WINDOW))

describe('isTrackerEntry', () => {
  it('counts a track entry or a minutes activity whose type is the tracker id', () => {
    expect(isTrackerEntry(track('e', T8), 'vitd')).toBe(true)
    expect(isTrackerEntry(activity('e', T8, 'vitd'), 'vitd')).toBe(true)
  })

  it('ignores other trackers and built-in activity types', () => {
    expect(isTrackerEntry(track('e', T8, 'iron'), 'vitd')).toBe(false)
    expect(isTrackerEntry(activity('e', T8, 'tummy'), 'vitd')).toBe(false)
  })
})

describe('matchOccurrences', () => {
  it('uses only the earlier of two entries for one time and leaves a later time unmatched', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T12)
    expect(run([a, b], [track('e2', T8 + 10 * MIN), track('e1', T8 + 5 * MIN)])).toEqual({ [a.key]: 'e1' })
  })

  it('gives one entry to the earlier of two close times', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T8 + 30 * MIN)
    expect(run([a, b], [track('e', T8 + 10 * MIN)])).toEqual({ [a.key]: 'e' })
  })

  it('opens grace minutes before the time', () => {
    const a = occ('vitd', T8)
    expect(run([a], [track('e', T8 - GRACE - 1)])).toEqual({})
    expect(run([a], [track('e', T8 - GRACE)])).toEqual({ [a.key]: 'e' })
  })

  it('never lets an entry at or before the previous time satisfy the next one', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T8 + 30 * MIN)
    const out = run([a, b], [track('first', T8 - 5 * MIN), track('atPrev', T8)])
    expect(out).toEqual({ [a.key]: 'first' })
  })

  it('lets an entry one ms after the previous time satisfy the next one', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T8 + 30 * MIN)
    expect(run([a, b], [track('early', T8 - MIN), track('e', T8 + 1)])).toEqual({ [a.key]: 'early', [b.key]: 'e' })
  })

  it('counts ad hoc entries and minutes activities with the tracker id', () => {
    const a = occ('tummy-time', T8)
    expect(run([a], [activity('m', T8 + 5 * MIN, 'tummy-time')])).toEqual({ [a.key]: 'm' })
  })

  it('ignores another tracker and a built-in activity type at the same time', () => {
    const a = occ('vitd', T8)
    expect(run([a], [track('other', T8, 'iron'), activity('tummy', T8, 'tummy')])).toEqual({})
  })

  it('does no child filtering: it trusts the events it is given', () => {
    const a = occ('vitd', T8)
    expect(run([a], [{ ...track('e', T8), childId: 'other-child' }])).toEqual({ [a.key]: 'e' })
  })

  it('gives the same result whatever the event order, breaking equal times by id', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T12)
    const events = [track('z', T8), track('a', T8), track('m', T12)]
    const expected = { [a.key]: 'a', [b.key]: 'm' }
    expect(run([a, b], events)).toEqual(expected)
    expect(run([a, b], [...events].reverse())).toEqual(expected)
  })

  it('with grace 0 opens exactly at the time, and handles no occurrences', () => {
    const a = occ('vitd', T8)
    expect(run([a], [track('e', T8 - 1)], { graceMin: 0 })).toEqual({})
    expect(run([a], [track('e', T8)], { graceMin: 0 })).toEqual({ [a.key]: 'e' })
    expect(run([], [track('e', T8)])).toEqual({})
  })

  it('gives an entry at the next time to the next occurrence, not the earlier', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T9)
    expect(run([a, b], [track('e', T9)])).toEqual({ [b.key]: 'e' })
  })

  it('lets a late entry count until the next time opens its own grace window', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T12)
    expect(run([a, b], [track('late', T8 + GRACE + 1)])).toEqual({ [a.key]: 'late' })
    expect(run([a, b], [track('edge', T12 - GRACE - 1)])).toEqual({ [a.key]: 'edge' })
    expect(run([a, b], [track('early', T12 - GRACE)])).toEqual({ [b.key]: 'early' })
  })

  it('gives an entry logged shortly before today\'s time to today, not to yesterday\'s open time', () => {
    const grace = { graceMin: 30 }
    const yesterday = occ('vitd', T8 - 24 * HOUR)
    const today = occ('vitd', T8)
    const wide: ScheduleWindow = { startMs: T8 - 24 * HOUR - HOUR, endMs: T8 + HOUR }
    const out = Object.fromEntries(matchOccurrences([yesterday, today], [track('e', T8 - 10 * MIN)], grace, wide))
    expect(out).toEqual({ [today.key]: 'e' })
  })

  it('ends the last occurrence window at the end of the planned window', () => {
    const a = occ('vitd', T8)
    expect(run([a], [track('e', WINDOW.endMs - 1)])).toEqual({ [a.key]: 'e' })
    expect(run([a], [track('e', WINDOW.endMs)])).toEqual({})
  })

  it('keeps skipped times in the chain without letting them take an entry', () => {
    const a = occ('vitd', T8)
    const skipped = occ('vitd', T9, true)
    const c = occ('vitd', T12)
    // Inside the skipped time's span: the clamp at 09:00 keeps it from c, so it falls back to a.
    expect(run([a, skipped, c], [track('e', T9 + 5 * MIN)])).toEqual({})
    expect(run([a, skipped, c], [track('e', T9 - 5 * MIN)])).toEqual({ [a.key]: 'e' })
  })

  it('gives one entry to the earliest time whose window holds it', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T9)
    expect(run([a, b], [track('e', T8 + 50 * MIN)])).toEqual({ [a.key]: 'e' })
  })

  it('counts future-dated entries when no now is given', () => {
    const a = occ('vitd', T8)
    expect(run([a], [track('e', T8 + 2 * HOUR)])).toEqual({ [a.key]: 'e' })
  })

  it('ignores entries stamped beyond now plus the tolerance, and keeps those within it', () => {
    const a = occ('vitd', T8)
    const now = T8 - HOUR
    const at = (entryAt: number) => Object.fromEntries(matchOccurrences([a], [track('e', entryAt)], CONFIG, WINDOW, now))
    expect(at(now + FUTURE_ENTRY_TOLERANCE_MIN * MIN)).toEqual({ [a.key]: 'e' })
    expect(at(now + FUTURE_ENTRY_TOLERANCE_MIN * MIN + 1)).toEqual({})
  })

  describe('equal times from a DST gap (built in ms)', () => {
    const first = { ...occ('vitd', T8), key: 'vitd:default:2026-03-08-0230', minute: 150 }
    const second = { ...occ('vitd', T8), key: 'vitd:default:2026-03-08-0330', minute: 210 }

    it('gives one entry at the shared instant to the first only', () => {
      expect(run([first, second], [track('e', T8)])).toEqual({ [first.key]: 'e' })
    })

    it('gives two entries at the shared instant to both, ordered by id', () => {
      expect(run([first, second], [track('b', T8), track('a', T8)])).toEqual({ [first.key]: 'a', [second.key]: 'b' })
    })
  })

  it('gives an entry inside two overlapping spans to the earlier time', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', T8 + 20 * MIN)
    expect(run([a, b], [track('e', T8 + 10 * MIN)], { graceMin: 30 })).toEqual({ [a.key]: 'e' })
  })

  it('lets a late entry count until the next time\'s grace opens, by design', () => {
    const a = occ('vitd', T8)
    const b = occ('vitd', DAY0 + 20 * HOUR)
    expect(run([a, b], [track('e', DAY0 + 18 * HOUR)])).toEqual({ [a.key]: 'e' })
  })

  it('matches activities of a built-in type when a tracker shares that id', () => {
    // Tracker ids share the activity type id space by design (minutes trackers log `activity` with type = tracker id).
    const a = occ('bath', T8)
    expect(run([a], [activity('e', T8, 'bath')])).toEqual({ [a.key]: 'e' })
  })

  it('does not change its inputs', () => {
    const occs = [occ('vitd', T12), occ('vitd', T8)]
    const events = [track('b', T12), track('a', T8)]
    const occsCopy = structuredClone(occs)
    const eventsCopy = structuredClone(events)
    run(occs, events)
    expect(occs).toEqual(occsCopy)
    expect(events).toEqual(eventsCopy)
  })
})
