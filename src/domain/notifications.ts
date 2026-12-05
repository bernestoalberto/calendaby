import type { NapForecast } from './analytics.model.js'
import type { BabyEvent } from './events.js'
import type { LogGap } from './logReminder.js'
import type { Tonight } from './outlook.model.js'
import { nightFeedsText } from './outlook.js'
import type { FeedForecast } from './predictions.model.js'
import { clockText, diaperForecast, feedForecast, sleepForecast } from './predictions.js'
import { isDaytime, type Schedule } from './schedule.js'
import { formatMinutes, sleepSessions, type DaySummary } from './summary.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'
import type { NapAlert } from './notifications.model.js'

const ROUTINE = 'routine' as const

export const NAP_SOON_ID = 101
export const NAP_DUE_ID = 102
export const WAKE_SOON_ID = 103
export const FEED_DUE_ID = 104
export const DIAPER_CHECK_ID = 105
export const BRIEFING_ID = 106
export const SLEEP_CHECK_ID = 107
export const NO_LOGS_ID = 108
export const NIGHT_BRIEFING_ID = 109
export const ALL_ALERT_IDS = [NAP_SOON_ID, NAP_DUE_ID, WAKE_SOON_ID, FEED_DUE_ID, DIAPER_CHECK_ID, BRIEFING_ID, SLEEP_CHECK_ID, NO_LOGS_ID, NIGHT_BRIEFING_ID] as const

/** The `features` row that switches each alert on or off. */
const ALERT_FEATURE: Record<number, string> = {
  [NAP_SOON_ID]: 'alertWindDown',
  [NAP_DUE_ID]: 'alertNapDue',
  [WAKE_SOON_ID]: 'alertWake',
  [FEED_DUE_ID]: 'alertFeed',
  [DIAPER_CHECK_ID]: 'alertDiaper',
  [BRIEFING_ID]: 'alertBriefing',
  [SLEEP_CHECK_ID]: 'alertSleepCheck',
  [NO_LOGS_ID]: 'alertNoLogs',
  [NIGHT_BRIEFING_ID]: 'alertNightBriefing',
}
export const NAP_LEAD_MS = 15 * 60_000
const HOUR = 3_600_000

/**
 * A nudge for a sleep that has run longer than this baby's naps usually do, in case the wake-up was not logged. A nap is
 * checked after twice the usual nap (between 2 and 4 hours, 3 when there is no history); a night after 12 hours.
 */
export function sleepCheckAlert(
  baby: string,
  start: number,
  usualNapMin: number | undefined,
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'sleepCheckNapMinHours' | 'sleepCheckNapMaxHours' | 'sleepCheckNapDefaultHours' | 'sleepCheckNightHours'> = DEFAULT_TIMING_CONFIG,
): NapAlert | undefined {
  const night = !isDaytime(start, schedule)
  const napMs = Math.min(
    timing.sleepCheckNapMaxHours * HOUR,
    Math.max(
      timing.sleepCheckNapMinHours * HOUR,
      usualNapMin === undefined ? timing.sleepCheckNapDefaultHours * HOUR : usualNapMin * 2 * 60_000,
    ),
  )
  const at = start + (night ? timing.sleepCheckNightHours * HOUR : napMs)
  if (at <= now) return undefined
  return {
    id: SLEEP_CHECK_ID,
    at,
    title: `${baby}: still asleep?`,
    body: `Asleep since ${clockText(start)}. If ${baby} is up, log the wake-up so the sleep totals stay right.`,
    kind: ROUTINE,
  }
}

function feedTipText(feed: FeedForecast): string {
  if (feed.nextBreastSide) return ` Next nursing side: ${feed.nextBreastSide}.`
  if (feed.usualBottleMl) {
    const oz = (feed.usualBottleMl / 29.5735).toFixed(1)
    return ` Usual bottle: ~${feed.usualBottleMl} ml (${oz} oz).`
  }
  return ''
}

/**
 * Upcoming notifications for the current wake window:
 * 1) 15 minutes before the predicted nap (wind-down reminder)
 * 2) At the predicted nap time
 */
export function napAlerts(
  baby: string,
  forecast: NapForecast | undefined,
  asleep: boolean,
  now: number,
  timing: Pick<TimingConfig, 'napWindDownMin'> = DEFAULT_TIMING_CONFIG,
): NapAlert[] {
  if (asleep || forecast?.nextNapAt === undefined) return []
  const next = forecast.nextNapAt
  const windDownMin = timing.napWindDownMin
  const soonAt = next - windDownMin * 60_000
  const isBedtime = forecast.kind === 'bedtime'
  const out: NapAlert[] = []

  if (soonAt > now) {
    out.push({
      id: NAP_SOON_ID,
      at: soonAt,
      title: isBedtime ? `${baby}: bedtime in ${windDownMin} minutes` : `${baby}: nap in ${windDownMin} minutes`,
      body: `Predicted ${isBedtime ? 'bedtime' : 'nap'} around ${clockText(next)}. Good time to start winding down.`,
      kind: ROUTINE,
    })
  }
  if (next > now) {
    out.push({
      id: NAP_DUE_ID,
      at: next,
      title: isBedtime ? `${baby}: bedtime` : `${baby}: nap time`,
      body: `It's been ${formatMinutes(forecast.wakeWindowMin)} since ${baby} woke up.`,
      kind: ROUTINE,
    })
  }
  return out
}

/**
 * Smart agent notifications deduced from the baby's own sleep, feed, and diaper history:
 * - Nap wind-down (15m early) & nap sweet-spot
 * - Expected wake-up time when napping
 * - Next predicted feed (with usual bottle amount or next nursing side)
 * - Next diaper check reminder
 */
export function smartAlerts(
  baby: string,
  events: BabyEvent[],
  now: number,
  schedule: Schedule,
  on: (feature: string) => boolean = () => true,
  timing: Pick<
    TimingConfig,
    'napWindDownMin' | 'sleepCheckNapMinHours' | 'sleepCheckNapMaxHours' | 'sleepCheckNapDefaultHours' | 'sleepCheckNightHours'
  > = DEFAULT_TIMING_CONFIG,
): NapAlert[] {
  const sessions = sleepSessions(events)
  const currentSleep = sessions.at(-1)
  const asleep = currentSleep !== undefined && currentSleep.end === undefined
  const sleep = sleepForecast(events, now, schedule)
  const out = napAlerts(baby, sleep.nap, asleep, now, timing)

  if (asleep && sleep.expectedWakeAt !== undefined && sleep.usualNapMin !== undefined && sleep.expectedWakeAt > now) {
    out.push({
      id: WAKE_SOON_ID,
      at: sleep.expectedWakeAt,
      title: `${baby}: likely waking soon`,
      body: `${baby}'s daytime naps average ${formatMinutes(sleep.usualNapMin)}. Good window to prep the next feed.`,
      kind: ROUTINE,
    })
  }

  if (asleep && currentSleep) {
    const check = sleepCheckAlert(baby, currentSleep.start, sleep.usualNapMin, now, schedule, timing)
    if (check) out.push(check)
  }

  const feed = feedForecast(events, now)
  if (feed && feed.nextFeedAt > now && isDaytime(feed.nextFeedAt, schedule)) {
    out.push({
      id: FEED_DUE_ID,
      at: feed.nextFeedAt,
      title: `${baby}: feed window open`,
      body: `${baby} usually feeds every ${formatMinutes(feed.intervalMin)}.${feedTipText(feed)}`,
      kind: ROUTINE,
    })
  }

  const diaper = diaperForecast(events, now)
  if (!asleep && diaper && diaper.nextCheckAt > now && isDaytime(diaper.nextCheckAt, schedule)) {
    out.push({
      id: DIAPER_CHECK_ID,
      at: diaper.nextCheckAt,
      title: `${baby}: diaper check`,
      body: `It's been ${formatMinutes(diaper.intervalMin)} since the last diaper change.`,
      kind: ROUTINE,
    })
  }

  return out.filter((a) => on(ALERT_FEATURE[a.id]))
}

function nextDailyOccurrence(time: string, now: number): number {
  const [h, m] = time.split(':').map(Number)
  const today = new Date(now).setHours(h, m, 0, 0)
  return today > now ? today : new Date(today).setDate(new Date(today).getDate() + 1)
}

/** One note a day at `time` ("07:30"), with what recent nights looked like. */
export function briefingAlert(baby: string, time: string, recent: Tonight | undefined, now: number): NapAlert {
  const at = nextDailyOccurrence(time, now)
  const lately = recent
    ? ` Lately: ${nightFeedsText(recent.nightFeeds)}, longest stretch ~${formatMinutes(recent.longestStretchMin)}.`
    : ''
  return {
    id: BRIEFING_ID,
    at,
    title: `${baby}: good morning`,
    body: `Log the wake-up and Today will lay out the naps, feeds and bedtime ahead.${lately}`,
    kind: ROUTINE,
  }
}

/** One evening note a day at `time` ("19:30"), with today's summary and tonight's outlook. */
export function nightBriefingAlert(
  baby: string,
  time: string,
  summary: DaySummary | undefined,
  recent: Tonight | undefined,
  now: number,
): NapAlert {
  const at = nextDailyOccurrence(time, now)
  const dayParts = summary
    ? `${formatMinutes(summary.daySleepMinutes)} day sleep, ${summary.naps} naps, ${summary.feeds} feeds, ${summary.changes} diapers.`
    : 'Review today on Timeline and log bedtime when ready.'
  const tonightNote = recent?.bedtimeFrom ? ` Typical bedtime ~${clockText(recent.bedtimeFrom)}.` : ''
  return {
    id: NIGHT_BRIEFING_ID,
    at,
    title: `${baby}: evening summary`,
    body: `Today: ${dayParts}${tonightNote}`,
    kind: 'night-briefing',
  }
}

/** The text of the "nothing logged" reminder at `now`, shared by the notification and the card on Today. */
export function logGapText(baby: string, gap: LogGap, now: number): { title: string; body: string } {
  const span = formatMinutes(Math.floor((now - gap.since) / 3_600_000) * 60)
  return gap.kind === 'today'
    ? { title: `${baby}: nothing logged today`, body: `No feeds, sleeps or diapers yet today. A quick tap keeps the predictions right.` }
    : { title: `${baby}: nothing logged for ${span}`, body: `The last log was at ${clockText(gap.since)}. Add what happened since, or a note if all is quiet.` }
}

/** Fires when a quiet stretch reaches the reminder. Logging anything reschedules it. */
export function logGapAlert(baby: string, gap: LogGap | undefined, now: number): NapAlert[] {
  return gap && gap.dueAt > now ? [{ id: NO_LOGS_ID, at: gap.dueAt, ...logGapText(baby, gap, gap.dueAt), kind: ROUTINE }] : []
}
