import { addDays, recentNapLengths, startOfDay, usualNapLength } from './analytics.js'
import { ageLabel, type AgeNorm } from './ageNorms.js'
import { PAST_WEEK_MS, RECENT_DAYS_MS } from './durations.js'
import type { BabyEvent } from './events.js'
import { feedForecast } from './predictions.js'
import { activeWindow, atMinute, isDaytime, minuteOfDay, setWindowTarget, type Schedule } from './schedule.js'
import type { Basis, Outlook, OutlookItem, RangeResult, SetWindow, Tonight, WakeWindow } from './outlook.model.js'
import { formatMinutes, sleepSessions, type SleepSession } from './summary.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

const MIN = 60_000
const HOUR = 60 * MIN
const windDownAdvice = (min: number) => `Start a calm ${min}-minute wind-down (dim light, fresh diaper) as the window opens; yawning or rubbing eyes means now.`
const BEDTIME_ROUTINE_ADVICE = 'Start your bedtime routine 20–30 minutes before.'
const NEXT_FEED_ADVICE = 'Good window to get the next feed ready.'
const HUNGER_CUES_ADVICE = 'Watch for early hunger cues: rooting, hands to mouth.'

/** Value at fraction q of the sorted list, interpolated. */
export function quantile(values: number[], q: number): number {
  const s = [...values].sort((a, b) => a - b)
  const pos = (s.length - 1) * q
  const lo = Math.floor(pos)
  return s[lo] + (s[Math.ceil(pos)] - s[lo]) * (pos - lo)
}

/** The middle half of recent values: an honest range instead of one average. */
function middleHalf(values: number[]): [number, number] {
  return [quantile(values, 0.25), quantile(values, 0.75)]
}

/** Daytime sleeps that started before `s` on the same day; 0 means `s` is the first nap. */
function napIndex(sessions: SleepSession[], s: { start: number }, schedule: Schedule): number {
  const day = startOfDay(s.start)
  return sessions.filter((o) => o.start < s.start && o.start >= day && isDaytime(o.start, schedule)).length
}

function recentWakeWindows(sessions: SleepSession[], now: number, schedule: Schedule): WakeWindow[] {
  const since = now - 5 * 24 * HOUR
  const out: WakeWindow[] = []
  for (let i = 1; i < sessions.length; i++) {
    const prevEnd = sessions[i - 1].end
    if (prevEnd === undefined || prevEnd < since || !isDaytime(sessions[i].start, schedule)) continue
    const gap = sessions[i].start - prevEnd
    // Longer gaps are missed logs, shorter ones are stirrings.
    if (gap >= 15 * MIN && gap <= 6 * HOUR) out.push({ minutes: gap / MIN, napIndex: napIndex(sessions, sessions[i], schedule) })
  }
  return out
}

/** Range in minutes from own data, the age norm, or a blend of both. */
function rangeFor(own: number[], norm: [number, number] | undefined, minSamples: number): RangeResult | undefined {
  if (own.length >= minSamples) return { range: middleHalf(own), basis: 'own' }
  if (!norm) return own.length >= 2 ? { range: middleHalf(own), basis: 'own' } : undefined
  if (own.length === 0) return { range: norm, basis: 'age' }
  const mid = quantile(own, 0.5)
  return { range: [(mid + norm[0]) / 2, (mid + norm[1]) / 2], basis: 'blend' }
}

function basisNote(basis: Basis, weeks: number | undefined): string {
  if (basis === 'set') return 'Your window'
  if (basis === 'own') return 'From your logs'
  const age = weeks === undefined ? '' : ` for ${ageLabel(weeks)}`
  return basis === 'age' ? `Typical${age}` : `Your logs and what is typical${age}`
}

function napTitle(index: number): string {
  return index === 0 ? 'First nap' : `Nap ${index + 1}`
}

/** The item for a window the parent set; undefined once it is more than an hour past. */
function parentSetItem(
  active: SetWindow,
  wokeAt: number,
  dayNaps: number,
  weeks: number | undefined,
  now: number,
  schedule: Schedule,
  windDownMin: number,
): OutlookItem | undefined {
  const t = setWindowTarget(wokeAt, active.kind, active.minutes, schedule)
  if (t === undefined || now > t + HOUR) return undefined
  const bed = active.kind === 'bedtime'
  return {
    id: active.kind,
    title: bed ? 'Bedtime' : napTitle(dayNaps),
    from: t,
    to: t,
    basis: 'set',
    note: basisNote('set', weeks),
    advice: bed ? BEDTIME_ROUTINE_ADVICE : windDownAdvice(windDownMin),
  }
}

/** The nap expected from a wake-window range taken from logs or the age table. */
function forecastNapItem(
  r: RangeResult,
  wokeAt: number,
  index: number,
  weeks: number | undefined,
  now: number,
  schedule: Schedule,
  windDownMin: number,
): OutlookItem | undefined {
  const from = wokeAt + r.range[0] * MIN
  const to = wokeAt + r.range[1] * MIN
  // Far past the range means a sleep was not logged; a stale nap would only mislead.
  if (now > to + HOUR || !isDaytime(from, schedule)) return undefined
  return { id: 'nap', title: napTitle(index), from, to, basis: r.basis, note: basisNote(r.basis, weeks), advice: windDownAdvice(windDownMin) }
}

function napItem(
  sessions: SleepSession[],
  norm: AgeNorm | undefined,
  weeks: number | undefined,
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'napWindDownMin' | 'predictionMinSamples'>,
): OutlookItem | undefined {
  const wokeAt = sessions.at(-1)?.end
  if (wokeAt === undefined) return undefined
  const windows = recentWakeWindows(sessions, now, schedule)
  const day = startOfDay(wokeAt)
  const dayNaps = sessions.filter((s) => s.start >= day && s.start <= wokeAt && isDaytime(s.start, schedule)).length
  const nextIndex = isDaytime(wokeAt, schedule) ? napIndex(sessions, { start: now }, schedule) : 0
  const sameSlot = windows.filter((w) => w.napIndex === nextIndex).map((w) => w.minutes)
  const own = sameSlot.length >= timing.predictionMinSamples ? sameSlot : windows.map((w) => w.minutes)
  const r = rangeFor(own, norm && [norm.wakeMinLow, norm.wakeMinHigh], timing.predictionMinSamples)
  const autoWakeMin = r ? Math.round((r.range[0] + r.range[1]) / 2) : undefined
  const usualNapMin = usualNapLength(sessions, now, schedule)
  const active = activeWindow({ awakeSince: wokeAt, dayNaps, schedule, autoWakeMin, usualNapMin })

  if (active.minutes !== null) {
    return parentSetItem({ kind: active.kind, minutes: active.minutes }, wokeAt, dayNaps, weeks, now, schedule, timing.napWindDownMin)
  }
  if (active.kind === 'bedtime') return undefined

  // Plenty of history but never this many naps: the next sleep is bedtime, not another nap.
  if (sameSlot.length === 0 && windows.length >= 2 * timing.predictionMinSamples) return undefined
  return r && forecastNapItem(r, wokeAt, nextIndex, weeks, now, schedule, timing.napWindDownMin)
}

function wakeItem(sessions: SleepSession[], now: number, schedule: Schedule): OutlookItem | undefined {
  const open = sessions.at(-1)
  if (!open || open.end !== undefined || !isDaytime(open.start, schedule)) return undefined
  if (schedule.napLength !== null) {
    const t = open.start + schedule.napLength * MIN
    return {
      id: 'wake',
      title: 'Wakes from nap',
      from: t,
      to: t,
      basis: 'set',
      note: basisNote('set', undefined),
      advice: NEXT_FEED_ADVICE,
    }
  }
  const lengths = recentNapLengths(sessions, now, schedule)
  if (lengths.length < 2) return undefined
  const [lo, hi] = middleHalf(lengths)
  return {
    id: 'wake',
    title: 'Wakes from nap',
    from: open.start + lo * MIN,
    to: open.start + hi * MIN,
    basis: 'own',
    note: basisNote('own', undefined),
    advice: NEXT_FEED_ADVICE,
  }
}

function feedAdvice(events: BabyEvent[], now: number): string {
  const f = feedForecast(events, now)
  if (f?.nextBreastSide) return `Start on the ${f.nextBreastSide} side.`
  if (f?.usualBottleMl) return `Usual bottle is about ${f.usualBottleMl} ml.`
  return HUNGER_CUES_ADVICE
}

function feedItem(events: BabyEvent[], now: number): OutlookItem | undefined {
  // Solids do not push back the next milk feed.
  const feeds = events
    .filter((e) => e.kind === 'feed' && e.method !== 'solids' && e.at >= now - RECENT_DAYS_MS && e.at <= now)
    .sort((a, b) => a.at - b.at)
  const gaps: number[] = []
  for (let i = 1; i < feeds.length; i++) {
    const gap = feeds[i].at - feeds[i - 1].at
    // Overnight stretches and split-feed double logs fall outside this band.
    if (gap >= 30 * MIN && gap <= 5 * HOUR) gaps.push(gap / MIN)
  }
  const last = feeds.at(-1)
  if (!last || gaps.length < 2 || now - last.at > 8 * HOUR) return undefined
  const [lo, hi] = middleHalf(gaps)
  const advice = feedAdvice(events, now)
  return { id: 'feed', title: 'Feed', from: last.at + lo * MIN, to: last.at + hi * MIN, basis: 'own', note: basisNote('own', undefined), advice }
}

/** Minutes after (nightStartMin - 60) of evening sleep starts over the last 7 days, wrap-safe across midnight. */
function bedtimeOffsets(sessions: SleepSession[], now: number, schedule: Schedule, bedtimeWindowMin: number): number[] {
  const anchorMin = ((schedule.nightStartMin - 60) % 1440 + 1440) % 1440
  return sessions
    .filter((s) => s.start >= now - PAST_WEEK_MS)
    .map((s) => (minuteOfDay(s.start) - anchorMin + 1440) % 1440)
    .filter((offset) => offset < bedtimeWindowMin)
}

function bedtimeItem(sessions: SleepSession[], now: number, schedule: Schedule, bedtimeWindowMin: number): OutlookItem | undefined {
  const offsets = bedtimeOffsets(sessions, now, schedule, bedtimeWindowMin)
  if (offsets.length < 2) return undefined
  const [lo, hi] = middleHalf(offsets)
  const anchor = atMinute(startOfDay(now), schedule.nightStartMin - 60)
  return {
    id: 'bedtime',
    title: 'Bedtime',
    from: anchor + lo * MIN,
    to: anchor + hi * MIN,
    basis: 'own',
    note: basisNote('own', undefined),
    advice: 'Short naps today? Aim for the early end of the range.',
  }
}

/** Night feeds and the longest sleep stretch over the last 5 nights, as medians. */
export function tonight(
  events: BabyEvent[],
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'bedtimeWindowMin'> = DEFAULT_TIMING_CONFIG,
): Tonight | undefined {
  const sessions = sleepSessions(events)
  const today = startOfDay(now)
  const feeds: number[] = []
  const stretches: number[] = []
  for (let i = 1; i <= 5; i++) {
    const from = atMinute(addDays(today, -i), schedule.nightStartMin)
    const to = atMinute(addDays(today, -i + 1), schedule.dayStartMin)
    const night = sessions.filter((s) => s.end !== undefined && s.start < to && s.end > from)
    if (night.length === 0) continue
    stretches.push(Math.max(...night.map((s) => (Math.min(s.end ?? 0, to) - Math.max(s.start, from)) / MIN)))
    // The bedtime feed is not a night feed.
    const asleep = Math.max(from, night[0].start)
    feeds.push(events.filter((e) => e.kind === 'feed' && e.at > asleep && e.at < to).length)
  }
  if (stretches.length < 2) return undefined
  const bed = bedtimeItem(sessions, now, schedule, timing.bedtimeWindowMin)
  return {
    nights: stretches.length,
    bedtimeFrom: bed?.from,
    bedtimeTo: bed?.to,
    nightFeeds: Math.round(quantile(feeds, 0.5)),
    longestStretchMin: Math.round(quantile(stretches, 0.5)),
  }
}

/**
 * What is coming up for the rest of the day, each with a time range and where it came from.
 * Rules and statistics only; the agent explains these, it never invents its own times.
 */
export function outlook(
  events: BabyEvent[],
  norm: AgeNorm | undefined,
  weeks: number | undefined,
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'napWindDownMin' | 'predictionMinSamples'> & Partial<Pick<TimingConfig, 'bedtimeWindowMin'>> = DEFAULT_TIMING_CONFIG,
): Outlook {
  const bedtimeWindowMin = timing.bedtimeWindowMin ?? DEFAULT_TIMING_CONFIG.bedtimeWindowMin
  const sessions = sleepSessions(events)
  const nextSleep = napItem(sessions, norm, weeks, now, schedule, timing)
  const historicalBed = nextSleep?.id === 'bedtime' ? undefined : bedtimeItem(sessions, now, schedule, bedtimeWindowMin)
  const items = [nextSleep, wakeItem(sessions, now, schedule), feedItem(events, now), historicalBed]
    .filter((i): i is OutlookItem => i !== undefined && i.to + (i.basis === 'set' ? HOUR : 0) >= now)
    .sort((a, b) => a.from - b.from)
  return { items, tonight: tonight(events, now, schedule, { bedtimeWindowMin }) }
}

export function rangeText(item: { from: number; to: number }, clock: (ms: number) => string): string {
  const a = clock(item.from)
  const b = clock(item.to)
  return a === b ? a : `${a} – ${b}`
}

export function nightFeedsText(count: number): string {
  if (count === 0) return 'no night feeds'
  const plural = count === 1 ? '' : 's'
  return `about ${count} night feed${plural}`
}

export function tonightText(t: Tonight, clock: (ms: number) => string): string {
  const parts = [
    t.bedtimeFrom !== undefined && t.bedtimeTo !== undefined ? `bed ${rangeText({ from: t.bedtimeFrom, to: t.bedtimeTo }, clock)}` : '',
    t.nightFeeds === 0 ? `${nightFeedsText(0)} lately` : nightFeedsText(t.nightFeeds),
    `longest stretch ~${formatMinutes(t.longestStretchMin)}`,
  ]
  return parts.filter(Boolean).join(', ')
}
