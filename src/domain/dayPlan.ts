import type { AgeNorm } from './ageNorms.js'
import { startOfDay } from './analytics.js'
import type { DayPlanItem } from './dayPlan.model.js'
import type { BabyEvent } from './events.js'
import { outlook } from './outlook.js'
import { feedForecast, sleepForecast } from './predictions.js'
import { atMinute, type Schedule } from './schedule.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

const MIN = 60_000
const DEFAULT_NAP_MIN = 60
const MAX_ITEMS = 12

function feedLabel(events: readonly BabyEvent[]): string {
  // The next feed is milk, so a solids entry does not name it.
  const recent = events.findLast((e): e is Extract<BabyEvent, { kind: 'feed' }> => e.kind === 'feed' && e.method !== 'solids')
  if (!recent) return 'feed'
  if (recent.method === 'bottle') return 'bottle'
  return recent.method === 'breast' ? 'nursing' : 'feed'
}

function projectNaps(
  firstAt: number | undefined,
  wakeMin: number | undefined,
  napLen: number,
  nightAt: number,
  bedtime: number,
): DayPlanItem[] {
  const items: DayPlanItem[] = []
  let cursor = firstAt
  while (cursor !== undefined && cursor < bedtime - 30 * MIN && items.length < MAX_ITEMS) {
    const endAt = Math.min(cursor + napLen, bedtime - 30 * MIN)
    const isLate = cursor >= nightAt - 120 * MIN
    items.push({ at: cursor, ...(isLate ? { endAt } : {}), kind: 'nap', label: isLate ? 'nap' : 'Nap' })
    if (!wakeMin) break
    cursor = endAt + wakeMin * MIN
  }
  return items
}

function projectFeeds(events: BabyEvent[], now: number, bedtime: number, limit: number): DayPlanItem[] {
  const feed = feedForecast(events, now)
  if (!feed) return []
  const label = feedLabel(events)
  const items: DayPlanItem[] = []
  let fAt = feed.nextFeedAt
  while (fAt <= bedtime && items.length < limit) {
    if (fAt >= now - 15 * MIN) items.push({ at: fAt, kind: 'feed', label })
    fAt += feed.intervalMin * MIN
  }
  return items
}

/** Projects naps, feeds, and bedtime from `now` through tonight for sharing. */
export function buildDayPlan(
  events: BabyEvent[],
  norm: AgeNorm | undefined,
  weeks: number | undefined,
  now: number,
  schedule: Schedule,
  timing: TimingConfig = DEFAULT_TIMING_CONFIG,
): DayPlanItem[] {
  const sleep = sleepForecast(events, now, schedule, timing)
  const view = outlook(events, norm, weeks, now, schedule, timing)
  const nightAt = atMinute(startOfDay(now), schedule.nightStartMin)
  const bedtime = sleep.usualBedtimeAt && sleep.usualBedtimeAt >= now ? sleep.usualBedtimeAt : nightAt + 60 * MIN

  const firstNap = view.items.find((i) => i.id === 'nap')
  const firstAt = firstNap ? Math.round((firstNap.from + firstNap.to) / 2) : sleep.nap?.nextNapAt
  const napLen = (sleep.usualNapMin ?? DEFAULT_NAP_MIN) * MIN
  const wakeMin = sleep.nap?.wakeWindowMin ?? norm?.wakeMinLow

  const naps = projectNaps(firstAt, wakeMin, napLen, nightAt, bedtime)
  const feeds = projectFeeds(events, now, bedtime, MAX_ITEMS - naps.length)
  const items: DayPlanItem[] = [...naps, ...feeds]
  if (bedtime >= now) items.push({ at: bedtime, kind: 'bedtime', label: 'bedtime' })

  return items.sort((a, b) => a.at - b.at)
}

/** Formats a shareable plain-text schedule like "Today’s Plan\n\n11:50 AM - Nap...". */
export function formatDayPlan(items: readonly DayPlanItem[], clock: (ms: number) => string): string {
  if (items.length === 0) return 'Today’s Plan\n\nLog a few feeds and sleeps to build today’s schedule.'
  const lines = items.map((i) => (i.endAt ? `${clock(i.at)} - ${i.label} till ${clock(i.endAt)}` : `${clock(i.at)} - ${i.label}`))
  return `Today’s Plan\n\n${lines.join('\n')}`
}
