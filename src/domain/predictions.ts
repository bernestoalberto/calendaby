import { dailyStats, napForecast, startOfDay } from './analytics.js'
import { RECENT_DAYS_MS } from './durations.js'
import type { BabyEvent } from './events.js'
import type { DiaperForecast, FeedForecast, FeedItem, SleepForecast, SmartInsight } from './predictions.model.js'
import { atMinute, isDaytime, minuteOfDay, type Schedule } from './schedule.js'
import { formatMinutes, sleepSessions, type SleepSession } from './summary.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

const DAY_MS = 86_400_000

export function clockText(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** Mean minutes between neighbouring times, counting only gaps from 30 minutes to `maxHours`; undefined when fewer than two gaps qualify. */
function usualIntervalMin(times: number[], maxHours: number): number | undefined {
  const gaps: number[] = []
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1]
    if (gap >= 30 * 60_000 && gap <= maxHours * 3_600_000) gaps.push(gap)
  }
  if (gaps.length < 2) return undefined
  return Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length / 60_000)
}

function inferNextBreastSide(feeds: FeedItem[]): 'left' | 'right' | undefined {
  const lastBreast = [...feeds].reverse().find((f) => f.method === 'breast')
  if (!lastBreast) return undefined
  if (lastBreast.side === 'left') return 'right'
  if (lastBreast.side === 'right') return 'left'
  const left = lastBreast.leftMin ?? 0
  const right = lastBreast.rightMin ?? 0
  if (left === right) return undefined
  return left > right ? 'right' : 'left'
}

/** Deduces feeding cadence, typical bottle amount, and next nursing side from the last 3 days. */
export function feedForecast(events: BabyEvent[], now: number): FeedForecast | undefined {
  const since = now - RECENT_DAYS_MS
  const feeds = events
    // Solids do not push back the next milk feed.
    .filter((e): e is FeedItem => e.kind === 'feed' && e.method !== 'solids' && e.at >= since && e.at <= now)
    .sort((a, b) => a.at - b.at)
  if (feeds.length < 3) return undefined

  // Daytime-sized intervals between 30m and 5h avoid overnight stretches and split-feed double logs.
  const intervalMin = usualIntervalMin(feeds.map((f) => f.at), 5)
  if (intervalMin === undefined) return undefined
  const last = feeds.at(-1)!
  const bottles = feeds.filter((f) => f.method === 'bottle' && f.amountMl !== undefined)
  const usualBottleMl =
    bottles.length > 0 ? Math.round(bottles.reduce((a, f) => a + (f.amountMl ?? 0), 0) / bottles.length) : undefined

  return {
    intervalMin,
    lastFeedAt: last.at,
    nextFeedAt: last.at + intervalMin * 60_000,
    usualBottleMl,
    nextBreastSide: inferNextBreastSide(feeds),
  }
}

function completedDayNapMinutes(s: SleepSession, schedule: Schedule): number | undefined {
  if (s.end === undefined || !isDaytime(s.start, schedule)) return undefined
  const durMin = (s.end - s.start) / 60_000
  return durMin >= 15 && durMin <= 240 ? durMin : undefined
}

function eveningBedtimeOffsetMin(startMs: number, schedule: Schedule): number | undefined {
  const anchorMin = ((schedule.nightStartMin - 60) % 1440 + 1440) % 1440
  const offset = (minuteOfDay(startMs) - anchorMin + 1440) % 1440
  return offset < 300 ? offset : undefined
}

function averageRounded(values: number[], minCount: number): number | undefined {
  if (values.length < minCount) return undefined
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length)
}

/** Deduces usual nap length, expected wake time when asleep, and typical evening bedtime over the lookback window. */
export function sleepForecast(
  events: BabyEvent[],
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'predictionLookbackDays'> & Partial<Pick<TimingConfig, 'predictionMinSamples'>> = DEFAULT_TIMING_CONFIG,
): SleepForecast {
  const nap = napForecast(events, now, schedule, {
    predictionMinSamples: timing.predictionMinSamples ?? DEFAULT_TIMING_CONFIG.predictionMinSamples,
  })
  const since = now - timing.predictionLookbackDays * DAY_MS
  const sessions = sleepSessions(events).filter((s) => s.start >= since && s.start <= now)

  const napLengths = sessions.map((s) => completedDayNapMinutes(s, schedule)).filter((v): v is number => v !== undefined)
  const bedtimeOffsets = sessions.map((s) => eveningBedtimeOffsetMin(s.start, schedule)).filter((v): v is number => v !== undefined)

  const usualNapMin = schedule.napLength ?? averageRounded(napLengths, 2)
  const open = sessions.at(-1)
  const isDayNapOpen = open?.end === undefined && open !== undefined && isDaytime(open.start, schedule)
  const expectedWakeAt =
    isDayNapOpen && usualNapMin !== undefined ? open.start + usualNapMin * 60_000 : undefined

  const avgBedtimeOffset = averageRounded(bedtimeOffsets, 2)
  const usualBedtimeAt =
    avgBedtimeOffset === undefined
      ? undefined
      : atMinute(startOfDay(now), schedule.nightStartMin - 60) + avgBedtimeOffset * 60_000

  return { nap, usualNapMin, expectedWakeAt, usualBedtimeAt }
}

/** Deduces typical daytime diaper-change cadence from the last 3 days. */
export function diaperForecast(events: BabyEvent[], now: number): DiaperForecast | undefined {
  const since = now - RECENT_DAYS_MS
  const diapers = events
    .filter((e): e is Extract<BabyEvent, { kind: 'diaper' }> => e.kind === 'diaper' && e.at >= since && e.at <= now)
    .sort((a, b) => a.at - b.at)
  if (diapers.length < 3) return undefined

  const intervalMin = usualIntervalMin(diapers.map((d) => d.at), 6)
  if (intervalMin === undefined) return undefined
  const last = diapers.at(-1)!
  return {
    intervalMin,
    lastDiaperAt: last.at,
    nextCheckAt: last.at + intervalMin * 60_000,
  }
}

function buildWakeInsight(baby: string, sleep: SleepForecast, currentSleep: SleepSession, now: number): SmartInsight | undefined {
  if (sleep.expectedWakeAt === undefined || sleep.usualNapMin === undefined) return undefined
  const leftMin = Math.round((sleep.expectedWakeAt - now) / 60_000)
  const elapsedMin = Math.round((now - currentSleep.start) / 60_000)
  const advice =
    leftMin > 0
      ? `About ${formatMinutes(leftMin)} left in this nap — good window to prep the next feed or take a breather.`
      : `${baby} has slept ${formatMinutes(elapsedMin)} (usual is ${formatMinutes(sleep.usualNapMin)}) and may wake soon.`
  return {
    id: 'wake-prediction',
    kind: 'sleep',
    tone: 'lilac',
    title: leftMin > 0 ? `Likely waking around ${clockText(sleep.expectedWakeAt)}` : 'Passing usual nap length',
    prediction: `${baby}'s daytime naps average ${formatMinutes(sleep.usualNapMin)}.`,
    advice,
  }
}

function buildNapAdvice(nextNapAt: number, leftMin: number, collidesWithFeed: boolean, isBedtime: boolean, windDownMin: number): string {
  if (collidesWithFeed) {
    return `Next feed and ${isBedtime ? 'bedtime' : 'nap'} overlap around ${clockText(nextNapAt)} — offer a feed 20m early so hunger doesn't cut ${isBedtime ? 'bedtime' : 'the nap'} short.`
  }
  if (leftMin <= windDownMin) {
    return 'Start winding down now (dim lights, fresh diaper) before overtiredness kicks in.'
  }
  return `In ~${formatMinutes(Math.max(1, leftMin - windDownMin))}, start a calm ${windDownMin}-minute wind-down routine.`
}

function buildNapInsight(
  baby: string,
  sleep: SleepForecast,
  feed: FeedForecast | undefined,
  now: number,
  windDownMin: number,
): SmartInsight | undefined {
  if (sleep.nap?.nextNapAt === undefined) return undefined
  const nextNapAt = sleep.nap.nextNapAt
  const leftMin = Math.round((nextNapAt - now) / 60_000)
  if (leftMin < -60) return undefined

  const isBedtime = sleep.nap.kind === 'bedtime'
  const collidesWithFeed = feed !== undefined && Math.abs(feed.nextFeedAt - nextNapAt) <= 25 * 60_000
  const napSuffix = !isBedtime && sleep.usualNapMin ? ` (naps usually last ~${formatMinutes(sleep.usualNapMin)})` : ''
  const open = isBedtime ? 'Bedtime sweet-spot is open now' : 'Nap sweet-spot is open now'
  const upcoming = isBedtime ? 'Bedtime around' : 'Next nap around'
  const title = leftMin <= 0 ? open : `${upcoming} ${clockText(nextNapAt)}`
  return {
    id: 'nap-prediction',
    kind: 'sleep',
    tone: leftMin <= windDownMin ? 'oat' : 'lilac',
    title,
    prediction: `Based on ${baby}'s ${formatMinutes(sleep.nap.wakeWindowMin)} wake window${napSuffix}.`,
    advice: buildNapAdvice(nextNapAt, leftMin, collidesWithFeed, isBedtime, windDownMin),
  }
}

function buildFeedAdvice(feed: FeedForecast): string {
  if (feed.nextBreastSide) {
    const bottleFallback = feed.usualBottleMl ? `, or prep ~${feed.usualBottleMl} ml if offering a bottle.` : '.'
    return `Start on the ${feed.nextBreastSide} breast next to keep nursing balanced${bottleFallback}`
  }
  if (feed.usualBottleMl) {
    const oz = (feed.usualBottleMl / 29.5735).toFixed(1)
    return `Prep ~${feed.usualBottleMl} ml (${oz} oz) ahead of ${clockText(feed.nextFeedAt)}.`
  }
  return `Watch for early hunger cues (rooting, hands to mouth) around ${clockText(feed.nextFeedAt)}.`
}

function buildFeedInsight(baby: string, feed: FeedForecast | undefined, now: number): SmartInsight | undefined {
  if (!feed || now - feed.lastFeedAt > 8 * 3_600_000) return undefined
  const leftMin = Math.round((feed.nextFeedAt - now) / 60_000)
  const bottleNote = feed.usualBottleMl
    ? `usual bottle ~${feed.usualBottleMl} ml (${(feed.usualBottleMl / 29.5735).toFixed(1)} oz)`
    : ''
  const sideNote = feed.nextBreastSide ? `next nursing side: ${feed.nextBreastSide}` : ''
  const details = [`every ~${formatMinutes(feed.intervalMin)}`, bottleNote, sideNote].filter(Boolean).join(' • ')

  return {
    id: 'feed-prediction',
    kind: 'feed',
    tone: leftMin <= 0 ? 'oat' : 'sage',
    title: leftMin <= 0 ? 'Feed window open now' : `Next feed around ${clockText(feed.nextFeedAt)}`,
    prediction: `${baby} feeds ${details}.`,
    advice: buildFeedAdvice(feed),
  }
}

function buildRhythmInsight(
  events: BabyEvent[],
  baby: string,
  sleep: SleepForecast,
  now: number,
  schedule: Schedule,
): SmartInsight | undefined {
  const stats = dailyStats(events, 7, now, schedule)
  const todayStats = stats.at(-1)
  if (todayStats && sleep.usualNapMin && todayStats.naps >= 2) {
    const todayAvgNap = Math.round(todayStats.dayMin / todayStats.naps)
    if (todayAvgNap < sleep.usualNapMin * 0.75) {
      return {
        id: 'short-naps-advice',
        kind: 'rhythm',
        tone: 'oat',
        title: `Shorter naps today (${formatMinutes(todayAvgNap)} avg)`,
        prediction: `Today's ${todayStats.naps} naps averaged ${formatMinutes(todayAvgNap)} vs ${baby}'s usual ${formatMinutes(sleep.usualNapMin)}.`,
        advice: 'Short naps build sleep pressure faster — offer the next sleep or bedtime 15–20 minutes earlier than usual.',
      }
    }
  }

  if (sleep.usualBedtimeAt === undefined) return undefined
  const leadWake = formatMinutes(sleep.nap?.wakeWindowMin ?? 90)
  return {
    id: 'bedtime-prediction',
    kind: 'rhythm',
    tone: 'lilac',
    title: `Bedtime sweet-spot around ${clockText(sleep.usualBedtimeAt)}`,
    prediction: `Deduced from ${baby}'s evening sleep starts over the past week.`,
    advice: `Aim to finish the last nap at least ${leadWake} before ${clockText(sleep.usualBedtimeAt)} to build smooth bedtime pressure.`,
  }
}

/** Synthesizes data-backed predictions, deductions, and actionable advice from the baby's past logs. */
export function deduceInsights(
  events: BabyEvent[],
  baby: string,
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'napWindDownMin' | 'predictionLookbackDays'> = DEFAULT_TIMING_CONFIG,
): SmartInsight[] {
  const insights: SmartInsight[] = []
  const sleep = sleepForecast(events, now, schedule, timing)
  const feed = feedForecast(events, now)
  const diaper = diaperForecast(events, now)
  const currentSleep = sleepSessions(events).at(-1)
  const asleep = currentSleep !== undefined && currentSleep.end === undefined

  const sleepCard = asleep
    ? buildWakeInsight(baby, sleep, currentSleep, now)
    : buildNapInsight(baby, sleep, feed, now, timing.napWindDownMin)
  if (sleepCard) insights.push(sleepCard)

  const feedCard = buildFeedInsight(baby, feed, now)
  if (feedCard) insights.push(feedCard)

  const rhythmCard = buildRhythmInsight(events, baby, sleep, now, schedule)
  if (rhythmCard) insights.push(rhythmCard)

  if (diaper && !asleep && now - diaper.lastDiaperAt >= diaper.intervalMin * 60_000) {
    const agoMin = Math.round((now - diaper.lastDiaperAt) / 60_000)
    insights.push({
      id: 'diaper-check',
      kind: 'diaper',
      tone: 'sage',
      title: 'Diaper check due',
      prediction: `Last change was ${formatMinutes(agoMin)} ago (usual cadence: every ~${formatMinutes(diaper.intervalMin)}).`,
      advice: 'A fresh diaper before the next feed or nap helps prevent mid-nap wakeups.',
    })
  }

  return insights.slice(0, 4)
}
