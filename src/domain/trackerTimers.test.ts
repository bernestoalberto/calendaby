import { describe, expect, it } from 'vitest'
import {
  cancelTrackerTimer,
  clearTrackerTimersForTracker,
  dueTrackerTimers,
  formatTimerClock,
  hasRunningTrackerTimer,
  parseTrackerTimers,
  startTrackerTimer,
  stopTrackerTimer,
  TRACKER_TIMER_ID_BASE,
  TRACKER_TIMER_ID_COUNT,
  trackerElapsedMs,
  trackerTimerAlerts,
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
  alertMin: 5,
  alertRepeat: false,
  alertVibrate: 'pulse',
  alertHaptic: 'success',
  alertHapticPattern: '',
  alertMessage: '',
  state: 'active',
  pinned: true,
  sort: 0,
  schedule: '',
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

  it('builds future tracker-timer alerts and detects due timers', () => {
    const key = trackerTimerKey('default', 'tummy')
    const timers = startTrackerTimer({}, key, 100_000)
    const alerts = trackerTimerAlerts(timers, [TUMMY], 160_000)
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toMatchObject({
      at: 400_000,
      title: 'Tummy time (5 min)',
      kind: 'tracker-timer',
    })
    expect(alerts[0].id).toBeGreaterThanOrEqual(TRACKER_TIMER_ID_BASE)
    expect(alerts[0].id).toBeLessThan(TRACKER_TIMER_ID_BASE + TRACKER_TIMER_ID_COUNT)
    expect(dueTrackerTimers(timers, [TUMMY], 399_999)).toEqual([])
    expect(dueTrackerTimers(timers, [TUMMY], 400_000)).toEqual([{ id: `${key}:1`, key, vibrate: 'pulse', haptic: 'success', hapticPattern: '' }])
    expect(trackerTimerAlerts(timers, [TUMMY], 400_000)).toEqual([])

    const repeating: TrackerDef = { ...TUMMY, alertRepeat: true, alertVibrate: 'long', alertHaptic: 'custom', alertHapticPattern: '150, 80, 300', alertMessage: 'Switch sides' }
    const repAlerts = trackerTimerAlerts(timers, [repeating], 400_000)
    expect(repAlerts[0]).toMatchObject({ at: 700_000, title: 'Tummy time (10 min)', body: 'Switch sides' })
    expect(dueTrackerTimers(timers, [repeating], 700_000)).toEqual([{ id: `${key}:2`, key, vibrate: 'long', haptic: 'custom', hapticPattern: '150, 80, 300' }])
  })
})
