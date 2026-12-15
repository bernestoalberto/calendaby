import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { buildWidgetSnapshot, formatWidgetTime, parseWidgetAction } from './widgetSnapshot'

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const weekdayClock = (ms: number) =>
  `${new Date(ms).toLocaleDateString([], { weekday: 'short' })} ${clock(ms)}`

describe('parseWidgetAction', () => {
  it('accepts feed, diaper, and sleep', () => {
    expect(parseWidgetAction('feed')).toBe('feed')
    expect(parseWidgetAction('diaper')).toBe('diaper')
    expect(parseWidgetAction('sleep')).toBe('sleep')
  })

  it('rejects unknown strings and non-string values', () => {
    expect(parseWidgetAction('')).toBeUndefined()
    expect(parseWidgetAction('med')).toBeUndefined()
    expect(parseWidgetAction('FEED')).toBeUndefined()
    expect(parseWidgetAction(null)).toBeUndefined()
    expect(parseWidgetAction(undefined)).toBeUndefined()
    expect(parseWidgetAction({})).toBeUndefined()
    expect(parseWidgetAction({ action: 'feed' })).toBeUndefined()
    expect(parseWidgetAction(1)).toBeUndefined()
    expect(parseWidgetAction(0)).toBeUndefined()
  })
})

describe('formatWidgetTime', () => {
  it('returns an em dash when there is no timestamp', () => {
    const now = new Date(2026, 10, 5, 14, 0).getTime()
    expect(formatWidgetTime(undefined, now)).toBe('—')
  })

  it('shows only the clock time when on the same local day', () => {
    const at = new Date(2026, 10, 5, 9, 15).getTime()
    const now = new Date(2026, 10, 5, 14, 0).getTime()
    expect(formatWidgetTime(at, now)).toBe(clock(at))
  })

  it('adds the short weekday when on a different local day, even across midnight', () => {
    const yesterdayLate = new Date(2026, 10, 4, 23, 55).getTime()
    const todayEarly = new Date(2026, 10, 5, 0, 5).getTime()
    expect(formatWidgetTime(yesterdayLate, todayEarly)).toBe(weekdayClock(yesterdayLate))

    const older = new Date(2026, 10, 2, 16, 30).getTime()
    expect(formatWidgetTime(older, todayEarly)).toBe(weekdayClock(older))
  })
})

describe('buildWidgetSnapshot', () => {
  const now = new Date(2026, 10, 5, 15, 0).getTime()

  it('returns dashes, nulls, and asleep false for empty events', () => {
    expect(buildWidgetSnapshot([], now)).toEqual({
      feed: '—',
      diaper: '—',
      sleep: '—',
      feedAt: null,
      diaperAt: null,
      sleepAt: null,
      asleep: false,
      updatedAt: now,
      tiles: [],
    })
  })

  it('picks the latest feed and diaper by max timestamp even when unsorted and ignores other kinds', () => {
    const feedOld = new Date(2026, 10, 5, 8, 0).getTime()
    const feedNew = new Date(2026, 10, 5, 13, 30).getTime()
    const diaperNew = new Date(2026, 10, 5, 14, 15).getTime()
    const diaperOld = new Date(2026, 10, 4, 22, 0).getTime()
    const medLater = new Date(2026, 10, 5, 14, 45).getTime()

    const events: BabyEvent[] = [
      { id: 'f2', kind: 'feed', method: 'bottle', amountMl: 120, at: feedNew, loggedBy: 'Dad' },
      { id: 'f1', kind: 'feed', method: 'breast', at: feedOld, loggedBy: 'Mom' },
      { id: 'd1', kind: 'diaper', contents: 'wet', at: diaperOld, loggedBy: 'Mom' },
      { id: 'm1', kind: 'med', name: 'Vitamin D', at: medLater, loggedBy: 'Dad' },
      { id: 'n1', kind: 'note', note: 'Happy baby', at: medLater, loggedBy: 'Dad' },
      { id: 'd2', kind: 'diaper', contents: 'dirty', at: diaperNew, loggedBy: 'Dad' },
    ]

    const snap = buildWidgetSnapshot(events, now)
    expect(snap.feedAt).toBe(feedNew)
    expect(snap.feed).toBe(clock(feedNew))
    expect(snap.diaperAt).toBe(diaperNew)
    expect(snap.diaper).toBe(clock(diaperNew))
    expect(snap.sleepAt).toBeNull()
    expect(snap.sleep).toBe('—')
    expect(snap.asleep).toBe(false)
    expect(snap.updatedAt).toBe(now)
  })

  it('marks an open sleep session as asleep with the start time', () => {
    const s1Start = new Date(2026, 10, 5, 9, 0).getTime()
    const s1End = new Date(2026, 10, 5, 10, 15).getTime()
    const s2Start = new Date(2026, 10, 5, 13, 45).getTime()

    const events: BabyEvent[] = [
      { id: 's2s', kind: 'sleep', phase: 'start', at: s2Start, loggedBy: 'Dad' },
      { id: 's1e', kind: 'sleep', phase: 'end', at: s1End, loggedBy: 'Mom' },
      { id: 's1s', kind: 'sleep', phase: 'start', at: s1Start, loggedBy: 'Mom' },
    ]

    const snap = buildWidgetSnapshot(events, now)
    expect(snap.asleep).toBe(true)
    expect(snap.sleepAt).toBe(s2Start)
    expect(snap.sleep).toBe(clock(s2Start))
  })

  it('uses the last completed sleep end time when awake', () => {
    const yesterdayStart = new Date(2026, 10, 4, 20, 0).getTime()
    const yesterdayEnd = new Date(2026, 10, 4, 23, 55).getTime()

    const events: BabyEvent[] = [
      { id: 's1s', kind: 'sleep', phase: 'start', at: yesterdayStart, loggedBy: 'Mom' },
      { id: 's1e', kind: 'sleep', phase: 'end', at: yesterdayEnd, loggedBy: 'Mom' },
    ]

    const snap = buildWidgetSnapshot(events, now)
    expect(snap.asleep).toBe(false)
    expect(snap.sleepAt).toBe(yesterdayEnd)
    expect(snap.sleep).toBe(weekdayClock(yesterdayEnd))
  })
})
