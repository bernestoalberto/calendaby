import { describe, expect, it } from 'vitest'
import type { TrackerDef } from './trackerStore.model'
import { enumerateTrackerOccurrences, occurrenceKey, scheduleWindow } from './trackerSchedulePlan'

const LOOKBACK = { lookbackDays: 3 }
const NONE_SKIPPED: ReadonlySet<string> = new Set()
const CHILD = 'default'
const EIGHT_AM = 480

const local = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime()

const tracker = (id: string, schedule: string, state: TrackerDef['state'] = 'active'): TrackerDef => ({
  id,
  label: id,
  measure: 'count',
  unit: '',
  icon: 'pill',
  color: 'sage',
  quick: [],
  goal: null,
  alertMin: null,
  alertRepeat: false,
  alertVibrate: 'pulse',
  alertHaptic: 'success',
  alertHapticPattern: '',
  alertMessage: '',
  state,
  pinned: false,
  sort: 0,
  schedule,
})

const SINCE_LONG_AGO = local(2026, 1, 1)
const dailyAt = (times: string, since = SINCE_LONG_AGO) => `d;on;${since};${times}`

describe('occurrenceKey', () => {
  it('joins tracker and child with a colon, then a fixed-width day and time', () => {
    expect(occurrenceKey('vitamin-d', CHILD, new Date(2026, 2, 5), EIGHT_AM)).toBe('vitamin-d:default:2026-03-05-0800')
  })

  it('keeps keys distinct when a child id looks like a date suffix', () => {
    const tricky = occurrenceKey('t', 'x:y-2026-03-05', new Date(2026, 2, 5), EIGHT_AM)
    const plain = occurrenceKey('t', 'x', new Date(2026, 2, 5), EIGHT_AM)
    const plainOtherDay = occurrenceKey('t', 'x', new Date(2026, 2, 6), EIGHT_AM)
    expect(tricky).not.toBe(plain)
    expect(tricky).not.toBe(plainOtherDay)
    expect(tricky.startsWith(plain)).toBe(false)
    expect(plainOtherDay.startsWith(plain)).toBe(false)
  })
})

describe('scheduleWindow', () => {
  it('starts at local midnight lookbackDays back and ends at the next local midnight', () => {
    const win = scheduleWindow(local(2026, 6, 10, 14, 30), LOOKBACK)
    expect(win).toEqual({ startMs: local(2026, 6, 7), endMs: local(2026, 6, 11) })
  })

  it('counts calendar days across a year end and a month end', () => {
    expect(scheduleWindow(local(2027, 1, 2, 9), LOOKBACK).startMs).toBe(local(2026, 12, 30))
    expect(scheduleWindow(local(2026, 3, 2, 9), LOOKBACK).startMs).toBe(local(2026, 2, 27))
  })
})

describe('enumerateTrackerOccurrences', () => {
  const now = local(2026, 6, 10, 9)
  const win = scheduleWindow(now, LOOKBACK)

  it('lists every daily time in the window, including later today, sorted by time', () => {
    const out = enumerateTrackerOccurrences([tracker('vit', dailyAt('0800,2000'))], CHILD, win, NONE_SKIPPED)
    expect(out.map((o) => o.at)).toEqual([
      local(2026, 6, 7, 8), local(2026, 6, 7, 20),
      local(2026, 6, 8, 8), local(2026, 6, 8, 20),
      local(2026, 6, 9, 8), local(2026, 6, 9, 20),
      local(2026, 6, 10, 8), local(2026, 6, 10, 20),
    ])
    expect(out.every((o) => o.at < win.endMs)).toBe(true)
    expect(out[0]).toEqual({ key: 'vit:default:2026-06-07-0800', trackerId: 'vit', childId: CHILD, at: local(2026, 6, 7, 8), minute: EIGHT_AM, skipped: false })
  })

  it('lists weekly times only on the listed weekdays', () => {
    // 2026-06-07 is a Sunday (0), 2026-06-09 a Tuesday (2).
    const out = enumerateTrackerOccurrences([tracker('w', `w02;on;${SINCE_LONG_AGO};0800`)], CHILD, win, NONE_SKIPPED)
    expect(out.map((o) => o.at)).toEqual([local(2026, 6, 7, 8), local(2026, 6, 9, 8)])
  })

  it('never lists anything before the tracker was turned on; exactly at since counts', () => {
    const since = local(2026, 6, 9, 8)
    const out = enumerateTrackerOccurrences([tracker('vit', dailyAt('0800', since))], CHILD, win, NONE_SKIPPED)
    expect(out.map((o) => o.at)).toEqual([local(2026, 6, 9, 8), local(2026, 6, 10, 8)])
    const later = enumerateTrackerOccurrences([tracker('vit', dailyAt('0800', since + 1))], CHILD, win, NONE_SKIPPED)
    expect(later.map((o) => o.at)).toEqual([local(2026, 6, 10, 8)])
  })

  it('lets the window win when since is earlier than its start', () => {
    const out = enumerateTrackerOccurrences([tracker('vit', dailyAt('0800'))], CHILD, win, NONE_SKIPPED)
    expect(out.every((o) => o.at >= win.startMs)).toBe(true)
  })

  it('clamps each tracker by its own since', () => {
    const out = enumerateTrackerOccurrences(
      [tracker('a', dailyAt('0800', local(2026, 6, 10, 0))), tracker('b', dailyAt('0900', local(2026, 6, 9, 0)))],
      CHILD, win, NONE_SKIPPED,
    )
    expect(out.map((o) => `${o.trackerId}@${o.at}`)).toEqual([
      `b@${local(2026, 6, 9, 9)}`, `a@${local(2026, 6, 10, 8)}`, `b@${local(2026, 6, 10, 9)}`,
    ])
  })

  it('plans nothing for hidden, untracked or unscheduled trackers but keeps active siblings', () => {
    const out = enumerateTrackerOccurrences(
      [
        tracker('hidden', dailyAt('0800'), 'hidden'),
        tracker('off', `d;off;0;0800`),
        tracker('none', ''),
        tracker('junk', 'nonsense'),
        tracker('vit', dailyAt('0800', local(2026, 6, 10))),
      ],
      CHILD, win, NONE_SKIPPED,
    )
    expect(out.map((o) => o.trackerId)).toEqual(['vit'])
  })

  it('builds keys only for the active child it is given', () => {
    const trackers = [tracker('vit', dailyAt('0800'))]
    const a = enumerateTrackerOccurrences(trackers, 'a', win, NONE_SKIPPED)
    const b = enumerateTrackerOccurrences(trackers, 'b', win, NONE_SKIPPED)
    expect(a.every((o) => o.childId === 'a')).toBe(true)
    expect(b.every((o) => o.childId === 'b')).toBe(true)
    expect(a.some((o) => b.some((x) => x.key === o.key))).toBe(false)
  })

  it('marks occurrences whose key is in the skipped set', () => {
    const skipped = new Set(['vit:default:2026-06-08-0800'])
    const out = enumerateTrackerOccurrences([tracker('vit', dailyAt('0800'))], CHILD, win, skipped)
    expect(out.filter((o) => o.skipped).map((o) => o.key)).toEqual(['vit:default:2026-06-08-0800'])
  })
})
