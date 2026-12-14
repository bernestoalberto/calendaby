import { afterAll, describe, expect, it } from 'vitest'
import type { TrackerDef } from './trackerStore.model'
import { enumerateTrackerOccurrences, scheduleWindow } from './trackerSchedulePlan'

const ZONE = 'America/New_York'

// Pinned here, not in beforeAll: fixtures in describe bodies are built before any hook runs.
// Safe because vite.config.ts sets `test.isolate: true` (each file gets its own module and env state), so this zone never leaks.
const savedZone = process.env.TZ
process.env.TZ = ZONE
afterAll(() => {
  if (savedZone === undefined) delete process.env.TZ
  else process.env.TZ = savedZone
})

const EDT_OFFSET_MINUTES = 240
const EST_OFFSET_MINUTES = 300
const SPRING_GAP_RESOLVED_HOUR = 3
const LOOKBACK = { lookbackDays: 3 }
const NONE_SKIPPED: ReadonlySet<string> = new Set()

describe('time zone pinning', () => {
  it('really runs these tests in New York time, so the DST cases cross a real change', () => {
    expect(new Date(2026, 0, 15, 12).getTimezoneOffset()).toBe(EST_OFFSET_MINUTES)
    expect(new Date(2026, 2, 8, 12).getTimezoneOffset()).toBe(EDT_OFFSET_MINUTES)
    expect(new Date(2026, 2, 8, 2, 30).getHours()).toBe(SPRING_GAP_RESOLVED_HOUR)
    expect(new Date(2026, 10, 1, 1, 30).getTimezoneOffset()).toBe(EDT_OFFSET_MINUTES)
  })
})

const local = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime()

const tracker = (id: string, schedule: string): TrackerDef => ({
  id, label: id, measure: 'count', unit: '', icon: 'pill', color: 'sage', quick: [], goal: null, alertMin: null,
  alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '',
  state: 'active', pinned: false, sort: 0, schedule,
})

const SINCE = local(2026, 1, 1)

describe('schedule window across DST', () => {
  it('starts at local midnight calendar days back across spring forward', () => {
    expect(scheduleWindow(local(2026, 3, 9, 12), LOOKBACK)).toEqual({ startMs: local(2026, 3, 6), endMs: local(2026, 3, 10) })
  })

  it('starts at local midnight calendar days back across fall back', () => {
    expect(scheduleWindow(local(2026, 11, 2, 12), LOOKBACK)).toEqual({ startMs: local(2026, 10, 30), endMs: local(2026, 11, 3) })
  })
})

describe('occurrences across DST', () => {
  it('lists each weekly time exactly once on the spring-forward Sunday', () => {
    const win = scheduleWindow(local(2026, 3, 9, 12), LOOKBACK)
    const out = enumerateTrackerOccurrences([tracker('w', `w0;on;${SINCE};0100,0800,2000`)], 'default', win, NONE_SKIPPED)
    expect(out.map((o) => o.at)).toEqual([local(2026, 3, 8, 1), local(2026, 3, 8, 8), local(2026, 3, 8, 20)])
    expect(out.map((o) => o.key)).toEqual(['w:default:2026-03-08-0100', 'w:default:2026-03-08-0800', 'w:default:2026-03-08-2000'])
  })

  it('keeps a time inside the spring-forward gap as its own occurrence, resolved forward', () => {
    const win = scheduleWindow(local(2026, 3, 8, 12), LOOKBACK)
    const out = enumerateTrackerOccurrences([tracker('w', `w0;on;${SINCE};0230,0330`)], 'default', win, NONE_SKIPPED)
    expect(out).toHaveLength(2)
    expect(out[0].at).toBe(out[1].at)
    expect(out[0].key.endsWith('-0230')).toBe(true)
    expect(out[1].key.endsWith('-0330')).toBe(true)
  })

  it('lists a time in the repeated fall-back hour once', () => {
    const win = scheduleWindow(local(2026, 11, 1, 12), LOOKBACK)
    const out = enumerateTrackerOccurrences([tracker('w', `w0;on;${SINCE};0130`)], 'default', win, NONE_SKIPPED)
    expect(out).toHaveLength(1)
    expect(out[0].key).toBe('w:default:2026-11-01-0130')
  })

  it('lists one 08:00 per day across fall back, on the local clock', () => {
    const win = scheduleWindow(local(2026, 11, 2, 12), LOOKBACK)
    const out = enumerateTrackerOccurrences([tracker('d', `d;on;${SINCE};0800`)], 'default', win, NONE_SKIPPED)
    expect(out.map((o) => new Date(o.at).getHours())).toEqual([8, 8, 8, 8])
    expect(out.map((o) => o.at)).toEqual([local(2026, 10, 30, 8), local(2026, 10, 31, 8), local(2026, 11, 1, 8), local(2026, 11, 2, 8)])
  })
})
