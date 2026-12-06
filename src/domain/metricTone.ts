import type { NapForecast } from './analytics.model'
import type { MetricTone } from './metricTone.model'
import { minuteOfDay, type Schedule } from './schedule'

const MIN_DAY_FRACTION = 0.15
const ON_TRACK_RATIO = 0.85
const WARN_RATIO = 0.5
const EARLY_MORNING_FRACTION = 0.2
const OVERDUE_WARN_MIN = 30

export const DEFAULT_FEED_DAILY_TARGET = 6
export const DEFAULT_DIAPER_DAILY_TARGET = 6
export const DEFAULT_TUMMY_GOAL_MIN = 30

const HOUR_MS = 3_600_000
export const FEED_GOOD_MS = 3.5 * HOUR_MS
export const FEED_WARN_MS = 5 * HOUR_MS
export const DIAPER_GOOD_MS = 3.5 * HOUR_MS
export const DIAPER_WARN_MS = 5 * HOUR_MS
export const ACTIVITY_GOOD_MS = 18 * HOUR_MS
export const ACTIVITY_WARN_MS = 36 * HOUR_MS

/** Fraction of the daytime window elapsed so far (floored at 0.15 so early morning is not penalized). */
export function dayFraction(now: number, schedule: Schedule): number {
  const span = Math.max(60, schedule.nightStartMin - schedule.dayStartMin)
  const into = minuteOfDay(now) - schedule.dayStartMin
  return Math.min(1, Math.max(MIN_DAY_FRACTION, into / span))
}

/** Red/yellow/green status for a cumulative daily metric against its goal, paced by `elapsed`. */
export function progressTone(actual: number, goal: number, elapsed = 1): MetricTone {
  if (goal <= 0) return 'good'
  if (actual <= 0 && elapsed <= EARLY_MORNING_FRACTION) return 'warn'
  const expected = goal * Math.max(MIN_DAY_FRACTION, Math.min(1, elapsed))
  const ratio = actual / expected
  if (ratio >= ON_TRACK_RATIO) return 'good'
  if (ratio >= WARN_RATIO) return 'warn'
  return 'low'
}

/** Red/yellow/green status for how recent an event is. */
export function recencyTone(ageMs: number | undefined, goodMaxMs: number, warnMaxMs: number): MetricTone {
  if (ageMs === undefined || ageMs < 0) return 'low'
  if (ageMs <= goodMaxMs) return 'good'
  if (ageMs <= warnMaxMs) return 'warn'
  return 'low'
}

/** Red/yellow/green status for sleep / wake-window progress. */
export function sleepTone(asleep: boolean, forecast: NapForecast | undefined, now: number): MetricTone {
  if (asleep) return 'good'
  if (!forecast?.nextNapAt) return 'good'
  const overdueMin = Math.round((now - forecast.nextNapAt) / 60_000)
  if (overdueMin <= 0) return 'good'
  if (overdueMin <= OVERDUE_WARN_MIN) return 'warn'
  return 'low'
}

export function metricClass(tone: MetricTone | undefined): string | undefined {
  return tone ? `metric-${tone}` : undefined
}
