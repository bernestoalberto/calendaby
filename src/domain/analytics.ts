import type { DayStats, NapForecast, NapOutlook } from './analytics.model.js'
import { PAST_WEEK_MS, RECENT_DAYS_MS } from './durations.js'
import type { BabyEvent } from './events.js'
import { activeWindow, atMinute, isDaytime, setWindowTarget, type Schedule } from './schedule.js'
import { overlap, sleepSessions, type SleepSession } from './summary.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

export function startOfDay(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export function addDays(day: number, n: number): number {
  const d = new Date(day)
  d.setDate(d.getDate() + n)
  return startOfDay(d.getTime())
}

function addEventToDayStats(s: DayStats, e: BabyEvent): void {
  if (e.kind === 'feed') {
    s.feeds++
    if (e.method === 'breast') s.nursing++
    if (e.method === 'bottle') {
      s.bottles++
      s.bottleMl += e.amountMl ?? 0
    }
  } else if (e.kind === 'diaper') {
    if (e.contents !== 'dirty') s.wet++
    if (e.contents !== 'wet') s.dirty++
  }
}

/** One entry for each of the last `days` local days, oldest first; `build` gets that day's midnight and the next. */
export function eachDay<T>(days: number, now: number, build: (day: number, next: number) => T): T[] {
  const today = startOfDay(now)
  return Array.from({ length: days }, (_, k) => {
    const day = addDays(today, k + 1 - days)
    return build(day, addDays(day, 1))
  })
}

export function dailyStats(events: BabyEvent[], days: number, now: number, schedule: Schedule): DayStats[] {
  const sessions = sleepSessions(events).map((s) => ({ start: s.start, end: s.end ?? now }))
  return eachDay(days, now, (day, next) => {
    const morning = atMinute(day, schedule.dayStartMin)
    const evening = atMinute(day, schedule.nightStartMin)
    const s: DayStats = { day, nightMin: 0, dayMin: 0, naps: 0, feeds: 0, nursing: 0, bottles: 0, bottleMl: 0, wet: 0, dirty: 0 }
    for (const { start, end } of sessions) {
      const night = overlap(start, end, day, morning) + overlap(start, end, evening, next)
      const daytime = overlap(start, end, morning, evening)
      s.nightMin += night / 60_000
      s.dayMin += daytime / 60_000
      if (start >= morning && start < evening) s.naps++
    }
    for (const e of events) {
      if (e.at >= day && e.at < next) addEventToDayStats(s, e)
    }
    s.nightMin = Math.round(s.nightMin)
    s.dayMin = Math.round(s.dayMin)
    return s
  })
}

/** Completed daytime nap lengths in minutes over the last 7 days, within 15–240m. */
export function recentNapLengths(sessions: SleepSession[], now: number, schedule: Schedule): number[] {
  const since = now - PAST_WEEK_MS
  return sessions
    .filter((s) => s.end !== undefined && s.start >= since && isDaytime(s.start, schedule))
    .map((s) => ((s.end ?? 0) - s.start) / 60_000)
    .filter((m) => m >= 15 && m <= 240)
}

/** Average recent daytime nap length in minutes (requires at least 2 naps in the last 7 days). */
export function usualNapLength(sessions: SleepSession[], now: number, schedule: Schedule): number | undefined {
  const lengths = recentNapLengths(sessions, now, schedule)
  if (lengths.length < 2) return undefined
  return Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length)
}

/** The baby's own recent wake window, and what applies after the last sleep ended (nothing while asleep). */
function afterLastSleep(events: BabyEvent[], now: number, schedule: Schedule, minSamples: number) {
  const sessions = sleepSessions(events)
  const since = now - RECENT_DAYS_MS
  const gaps: number[] = []
  for (let i = 1; i < sessions.length; i++) {
    const prevEnd = sessions[i - 1].end
    const start = sessions[i].start
    if (prevEnd === undefined || prevEnd < since) continue
    const gap = start - prevEnd
    // Ignore missed logs (very long gaps) and brief stirrings.
    if (gap >= 15 * 60_000 && gap <= 6 * 3_600_000) gaps.push(gap)
  }
  const autoWakeMin =
    gaps.length >= minSamples
      ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length / 60_000)
      : undefined
  const last = sessions.at(-1)
  if (last?.end === undefined) return { autoWakeMin }
  const awakeSince = last.end
  const day = startOfDay(awakeSince)
  const dayNaps = sessions.filter((s) => s.start >= day && s.start <= awakeSince && isDaytime(s.start, schedule)).length
  const usualNapMin = usualNapLength(sessions, now, schedule)
  const active = activeWindow({ awakeSince, dayNaps, schedule, autoWakeMin, usualNapMin })
  return { autoWakeMin, awake: { since: awakeSince, active } }
}

/** The forecast, and whether a parent-set window applies now but the day and night hours rule it out. */
export function napOutlook(
  events: BabyEvent[],
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'predictionMinSamples'> = DEFAULT_TIMING_CONFIG,
): NapOutlook {
  const { autoWakeMin, awake } = afterLastSleep(events, now, schedule, timing.predictionMinSamples)
  if (!awake) {
    const forecast: NapForecast | undefined = autoWakeMin === undefined ? undefined : { wakeWindowMin: autoWakeMin, basis: 'own' }
    return { forecast, napDropped: false }
  }
  const { since: awakeSince, active } = awake
  if (active.minutes !== null) {
    const nextNapAt = setWindowTarget(awakeSince, active.kind, active.minutes, schedule)
    if (nextNapAt === undefined) return { forecast: undefined, napDropped: true }
    return { forecast: { wakeWindowMin: active.minutes, awakeSince, nextNapAt, basis: 'set', kind: active.kind }, napDropped: false }
  }
  if (autoWakeMin === undefined) return { forecast: undefined, napDropped: false }
  const nextNapAt = awakeSince + autoWakeMin * 60_000
  return { forecast: { wakeWindowMin: autoWakeMin, awakeSince, nextNapAt, basis: 'own', kind: active.kind }, napDropped: false }
}

/** Next nap or bedtime from the parent's set window or this baby's own recent wake windows. */
export function napForecast(
  events: BabyEvent[],
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'predictionMinSamples'> = DEFAULT_TIMING_CONFIG,
): NapForecast | undefined {
  return napOutlook(events, now, schedule, timing).forecast
}
