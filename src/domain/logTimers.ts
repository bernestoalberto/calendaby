import { z } from 'zod'
import type { LogTimerKind } from './logTimers.model.js'
import type { LogLimits } from './timingConfig.model.js'
import type { TrackerTimerMap } from './trackerTimers.model'

export const LOG_TIMERS_SETTING = 'logTimers'

/** The setting that holds the longest entry for each stopwatch kind (see `LogLimits`). */
const LOG_TIMER_LIMIT_KEY: Record<LogTimerKind, keyof LogLimits> = { pump: 'pumpMaxMin', activity: 'activityMaxMin' }

const Stored = z.record(z.string(), z.object({ startedAt: z.int().positive() }))

export const logTimerKey = (childId: string, kind: LogTimerKind): string => `${childId}:${kind}`

/** Reads the stored timers; corrupt or missing data is no timers running. */
export function parseLogTimers(raw: string | undefined): TrackerTimerMap {
  if (!raw) return {}
  try {
    const parsed = Stored.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : {}
  } catch {
    // Unreadable stored timers mean none are running, rather than a broken Log screen.
    return {}
  }
}

/**
 * Whole minutes between start and now, at least 1. Undefined when the stopwatch ran past the kind's limit: it was
 * almost surely forgotten, so the box stays empty for the parent to type the real time, not a clamped wrong one.
 */
export function timerMinutes(startedAt: number, now: number, kind: LogTimerKind, limits: LogLimits): number | undefined {
  const minutes = Math.max(1, Math.round((now - startedAt) / 60_000))
  return minutes > limits[LOG_TIMER_LIMIT_KEY[kind]] ? undefined : minutes
}
