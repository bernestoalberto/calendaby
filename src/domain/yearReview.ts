import { activityLabel, type ActivityType } from './activities.js'
import type { BabyEvent } from './events.js'
import { bodyUnits, formatMeasure } from './growth.js'
import { isDaytime, type Schedule } from './schedule.js'
import { overlap, sleepSessions, formatMinutes } from './summary.js'
import type { YearReview, YearReviewInput } from './yearReview.model.js'
import { formatAmount, localDay, type Unit } from '../ui/time.js'

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const DECEMBER_MONTH = 11
const ONE_DAY_MS = 86_400_000

/** Year-end review is shown only at the end of the year (December). */
export function isYearEndReviewSeason(now: number): boolean {
  return new Date(now).getMonth() === DECEMBER_MONTH
}

/** Years that have at least one logged event, newest first (falls back to current year). */
export function availableReviewYears(events: readonly BabyEvent[], now: number): number[] {
  const years = new Set<number>()
  for (const e of events) years.add(new Date(e.at).getFullYear())
  if (years.size === 0) years.add(new Date(now).getFullYear())
  return [...years].sort((a, b) => b - a)
}

function longestStreak(dayKeys: ReadonlySet<string>): number {
  if (dayKeys.size === 0) return 0
  const epochs = [...dayKeys].map((d) => new Date(`${d}T12:00:00`).getTime()).sort((a, b) => a - b)
  let best = 1
  let run = 1
  for (let i = 1; i < epochs.length; i++) {
    const diffDays = Math.round((epochs[i] - epochs[i - 1]) / ONE_DAY_MS)
    run = diffDays === 1 ? run + 1 : 1
    if (run > best) best = run
  }
  return best
}

function topEntry(counts: Map<string, number>): { key: string; count: number } | undefined {
  let bestKey: string | undefined
  let bestCount = 0
  for (const [k, v] of counts) {
    if (v > bestCount) {
      bestKey = k
      bestCount = v
    }
  }
  return bestKey ? { key: bestKey, count: bestCount } : undefined
}

function summarizeSleep(events: readonly BabyEvent[], startMs: number, endMs: number, schedule: Schedule): YearReview['sleep'] {
  let totalMinutes = 0
  let naps = 0
  let longestStretchMin = 0
  let longestStretchAt: number | undefined
  for (const s of sleepSessions([...events])) {
    const end = s.end ?? endMs
    const ms = overlap(s.start, end, startMs, endMs)
    if (ms <= 0) continue
    const mins = Math.round(ms / 60_000)
    totalMinutes += mins
    if (isDaytime(s.start, schedule)) naps++
    if (mins > longestStretchMin) {
      longestStretchMin = mins
      longestStretchAt = Math.max(s.start, startMs)
    }
  }
  return { totalMinutes, naps, longestStretchMin, longestStretchAt }
}

function summarizeGrowth(events: readonly BabyEvent[], unit: Unit): YearReview['growth'] {
  const measures = events.filter((e): e is Extract<BabyEvent, { kind: 'measure' }> => e.kind === 'measure').sort((a, b) => a.at - b.at)
  const units = bodyUnits(unit)
  const weights = measures.map((m) => m.weightG).filter((v): v is number => v !== undefined)
  const lengths = measures.map((m) => m.lengthMm).filter((v): v is number => v !== undefined)
  const weightDelta = weights.length >= 2 ? (weights.at(-1) ?? weights[0]) - weights[0] : 0
  const lengthDelta = lengths.length >= 2 ? (lengths.at(-1) ?? lengths[0]) - lengths[0] : 0
  return {
    measurements: measures.length,
    weightDeltaText: weightDelta > 0 ? `+${formatMeasure('weight', weightDelta, units)}` : undefined,
    lengthDeltaText: lengthDelta > 0 ? `+${formatMeasure('length', lengthDelta, units)}` : undefined,
  }
}

function accumulateWakeEvents(
  inYear: readonly BabyEvent[],
  activityTypes: readonly ActivityType[],
): {
  feeding: YearReview['feeding']
  diapers: YearReview['diapers']
  activities: YearReview['activities']
} {
  const feeding: YearReview['feeding'] = { feeds: 0, bottleMl: 0, nursingMinutes: 0, pumpMl: 0 }
  const diapers: YearReview['diapers'] = { changes: 0, wet: 0, dirty: 0, both: 0 }
  const activityMins = new Map<string, number>()
  let totalMinutes = 0
  let milestonesYes = 0
  let vaccines = 0

  for (const e of inYear) {
    if (e.kind === 'feed') {
      feeding.feeds++
      feeding.bottleMl += e.amountMl ?? 0
      if (e.method === 'breast') feeding.nursingMinutes += e.durationMin ?? 0
    } else if (e.kind === 'pump') {
      feeding.pumpMl += e.amountMl ?? 0
    } else if (e.kind === 'diaper') {
      diapers.changes++
      diapers[e.contents]++
    } else if (e.kind === 'activity') {
      const mins = e.durationMin ?? 0
      totalMinutes += mins
      const label = activityLabel([...activityTypes], e.type)
      activityMins.set(label, (activityMins.get(label) ?? 0) + mins)
    } else if (e.kind === 'milestone' && e.state === 'yes') {
      milestonesYes++
    } else if (e.kind === 'vaccine') {
      vaccines++
    }
  }

  const top = topEntry(activityMins)
  return {
    feeding,
    diapers,
    activities: {
      totalMinutes,
      topActivity: top ? { label: top.key, minutes: top.count } : undefined,
      milestonesYes,
      vaccines,
    },
  }
}

export function buildYearReview({ events, year, unit, schedule, activityTypes }: YearReviewInput): YearReview {
  const startMs = new Date(year, 0, 1).getTime()
  const endMs = new Date(year + 1, 0, 1).getTime()
  const inYear = events.filter((e) => e.at >= startMs && e.at < endMs)

  const days = new Set<string>()
  const monthCounts = new Map<string, number>()
  const caregiverCounts = new Map<string, number>()
  for (const e of inYear) {
    days.add(localDay(e.at))
    const m = MONTH_NAMES[new Date(e.at).getMonth()] ?? ''
    if (m) monthCounts.set(m, (monthCounts.get(m) ?? 0) + 1)
    if (e.loggedBy) caregiverCounts.set(e.loggedBy, (caregiverCounts.get(e.loggedBy) ?? 0) + 1)
  }

  const busiest = topEntry(monthCounts)
  const caregiver = topEntry(caregiverCounts)
  const wake = accumulateWakeEvents(inYear, activityTypes)

  return {
    year,
    totalEvents: inYear.length,
    activeDays: days.size,
    longestStreakDays: longestStreak(days),
    busiestMonth: busiest ? { label: busiest.key, count: busiest.count } : undefined,
    topCaregiver: caregiver ? { name: caregiver.key, count: caregiver.count } : undefined,
    sleep: summarizeSleep(events, startMs, endMs, schedule),
    ...wake,
    growth: summarizeGrowth(inYear, unit),
  }
}

export function formatYearReviewText(r: YearReview, baby: string, unit: Unit): string {
  const feedDetail = r.feeding.bottleMl > 0 ? formatAmount(r.feeding.bottleMl, unit) : `${r.feeding.nursingMinutes}m nursing`
  const lines = [
    `${baby}'s ${r.year} Year in Review`,
    `• ${r.totalEvents} entries across ${r.activeDays} days (longest streak: ${r.longestStreakDays} days)`,
    `• Sleep: ${formatMinutes(r.sleep.totalMinutes)} (${r.sleep.naps} naps, longest stretch ${formatMinutes(r.sleep.longestStretchMin)})`,
    `• Feeds: ${r.feeding.feeds} (${feedDetail})`,
    `• Diapers: ${r.diapers.changes}`,
  ]
  if (r.activities.totalMinutes > 0) lines.push(`• Active play: ${formatMinutes(r.activities.totalMinutes)}`)
  if (r.growth.weightDeltaText) lines.push(`• Growth: ${r.growth.weightDeltaText}`)
  return lines.join('\n')
}
