import { describe, expect, it } from 'vitest'
import {
  cancelTrackerTimer,
  clearTrackerTimersForTracker,
  formatTimerClock,
  hasRunningTrackerTimer,
  parseTrackerTimers,
  startTrackerTimer,
  stopTrackerTimer,
  trackerElapsedMs,
  trackerTimerKey,
} from './trackerTimers'
import type { TrackerDef } from './trackerStore.model'

const TUMMY: TrackerDef = {
  id: 'tummy',
  label: 'Tummy time',
  measure: 'minutes',
  unit: 'min',
  icon: 'face',
  color: 'sage',
  quick: [3, 5, 10],
  goal: 30,
  state: 'active',
  pinned: true,
  sort: 0,
}

describe('trackerTimers', () => {
  it('parses valid JSON and falls back on corrupt input', () => {
    expect(parseTrackerTimers(undefined)).toEqual({})
    expect(parseTrackerTimers('not-json')).toEqual({})
    expect(parseTrackerTimers('{"default:tummy":{"startedAt":-5}}')).toEqual({})
    expect(parseTrackerTimers('{"default:tummy":{"startedAt":1000}}')).toEqual({ 'default:tummy': { startedAt: 1000 } })
  })

  it('starts, measures elapsed, stops with min 1m draft, and cancels', () => {
    const key = trackerTimerKey('default', 'tummy')
    const started = startTrackerTimer({}, key, 60_000)
    expect(hasRunningTrackerTimer(started)).toBe(true)
    expect(trackerElapsedMs(started, key, 90_000)).toBe(30_000)
    expect(formatTimerClock(30_000)).toBe('00:30')
    expect(formatTimerClock(3_665_000)).toBe('1:01:05')

    const { next, draft } = stopTrackerTimer(started, TUMMY, key, 90_000)
    expect(hasRunningTrackerTimer(next)).toBe(false)
    expect(draft).toEqual({ kind: 'activity', at: 60_000, type: 'tummy', durationMin: 1 })

    const cancelled = cancelTrackerTimer(started, key)
    expect(hasRunningTrackerTimer(cancelled)).toBe(false)
  })

  it('clears timers for a deleted/hidden tracker across children', () => {
    const timers = { 'default:tummy': { startedAt: 1000 }, 'c2:tummy': { startedAt: 2000 }, 'default:bath': { startedAt: 3000 } }
    expect(clearTrackerTimersForTracker(timers, 'tummy')).toEqual({ 'default:bath': { startedAt: 3000 } })
  })
})
