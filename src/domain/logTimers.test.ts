import { describe, expect, it } from 'vitest'
import { DEFAULT_TIMING_CONFIG } from './timingConfig'
import { logTimerKey, parseLogTimers, timerMinutes } from './logTimers'

const MIN = 60_000
const LIMITS = DEFAULT_TIMING_CONFIG

describe('logTimers', () => {
  it('rounds to whole minutes, at least 1', () => {
    expect(timerMinutes(0, 20 * MIN + 20_000, 'pump', LIMITS)).toBe(20)
    expect(timerMinutes(0, 5_000, 'activity', LIMITS)).toBe(1)
    expect(timerMinutes(0, LIMITS.pumpMaxMin * MIN, 'pump', LIMITS)).toBe(LIMITS.pumpMaxMin)
  })

  it('gives no minutes past the limit of the kind, so a forgotten stopwatch is never saved as a clamped value', () => {
    expect(timerMinutes(0, 6 * 60 * MIN, 'pump', LIMITS)).toBeUndefined()
    expect(timerMinutes(0, 9_999 * MIN, 'activity', LIMITS)).toBeUndefined()
  })

  it('follows the stored limit, not a fixed number', () => {
    expect(timerMinutes(0, 45 * MIN, 'pump', { ...LIMITS, pumpMaxMin: 30 })).toBeUndefined()
    expect(timerMinutes(0, 45 * MIN, 'pump', { ...LIMITS, pumpMaxMin: 60 })).toBe(45)
  })

  it('keys a timer by child and kind, so each baby has their own', () => {
    expect(logTimerKey('a', 'pump')).not.toBe(logTimerKey('b', 'pump'))
    expect(logTimerKey('a', 'pump')).not.toBe(logTimerKey('a', 'activity'))
  })

  it('reads stored timers and treats corrupt data as none running', () => {
    expect(parseLogTimers('{"a:pump":{"startedAt":5}}')).toEqual({ 'a:pump': { startedAt: 5 } })
    expect(parseLogTimers('nonsense')).toEqual({})
    expect(parseLogTimers('{"a:pump":{"startedAt":"x"}}')).toEqual({})
    expect(parseLogTimers(undefined)).toEqual({})
  })
})
