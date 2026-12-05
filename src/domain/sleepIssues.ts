import { dailyStats } from './analytics.js'
import type { SleepEvent } from './summary.model.js'
import type { BabyEvent } from './events.js'
import type { Schedule } from './schedule.js'
import { sleepLengthWarning } from './sleepWhen.js'
import { formatMinutes } from './summary.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

type SleepIssueKind = 'double_start' | 'orphan_end' | 'too_long' | 'still_open' | 'day_total'

export interface SleepIssue {
  /** Stable for the same problem, so a notification is sent once. */
  key: string
  kind: SleepIssueKind
  /** The entries to look at; empty for a whole day. */
  eventIds: string[]
  at: number
  message: string
}

const clock = (ms: number) => new Date(ms).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })
const dayName = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })

const minutesBetween = (from: number, to: number) => Math.floor((to - from) / 60_000)

const issue = (kind: SleepIssueKind, eventIds: string[], at: number, message: string): SleepIssue => ({ key: `${kind}:${eventIds.join(',') || at}`, kind, eventIds, at, message })

/** Problems in the order of the entries themselves: repeats, orphans and sessions that are too long. */
function entryIssues(sleeps: SleepEvent[], now: number, limitH: number): SleepIssue[] {
  const issues: SleepIssue[] = []
  let open: SleepEvent | undefined
  for (const e of sleeps) {
    if (e.phase === 'start') {
      if (open) issues.push(issue('double_start', [open.id, e.id], open.at, `Fell asleep at ${clock(open.at)} and again at ${clock(e.at)} with no wake-up between.`))
      open = e
      continue
    }
    if (!open) issues.push(issue('orphan_end', [e.id], e.at, `Woke up at ${clock(e.at)} with no fell-asleep before it.`))
    else if (sleepLengthWarning(open.at, e.at, limitH)) issues.push(tooLong(open, e))
    open = undefined
  }
  if (open && sleepLengthWarning(open.at, now, limitH)) issues.push(stillOpen(open, now))
  return issues
}

const tooLong = (start: SleepEvent, end: SleepEvent) =>
  issue('too_long', [start.id, end.id], start.at, `Sleep from ${clock(start.at)} to ${clock(end.at)} is ${formatMinutes(minutesBetween(start.at, end.at))}. Check the times.`)

const stillOpen = (start: SleepEvent, now: number) =>
  issue('still_open', [start.id], start.at, `Asleep since ${clock(start.at)} (${formatMinutes(minutesBetween(start.at, now))}). Log the wake-up if they are up.`)

/** Days before today only: today is still being logged. */
function dayTotalIssues(events: BabyEvent[], now: number, schedule: Schedule, maxDayHours: number): SleepIssue[] {
  return dailyStats(events, 14, now, schedule)
    .slice(0, -1)
    .map((d) => ({ day: d.day, hours: (d.nightMin + d.dayMin) / 60 }))
    .filter(({ hours }) => hours > maxDayHours)
    .map(({ day, hours }) => issue('day_total', [], day, `${dayName(day)} shows ${formatMinutes(Math.round(hours * 60))} of sleep. A sleep entry may be doubled or a wake-up missing.`))
}

/**
 * Entries in the sleep log that cannot all be true, so the parent can fix them. Nothing is changed or guessed: a problem is
 * pointed at, and the totals that depend on it are the parent's to correct.
 */
export function sleepIssues(
  events: BabyEvent[],
  now: number,
  limitH: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'sleepMaxDayHours'> = DEFAULT_TIMING_CONFIG,
): SleepIssue[] {
  const sleeps = events.filter((e): e is SleepEvent => e.kind === 'sleep' && e.at <= now).sort((a, b) => a.at - b.at)
  const found = entryIssues(sleeps, now, limitH)
  // A missing wake-up inflates the totals after it, so the root cause is shown first and the totals only when it is clean.
  const issues = found.length > 0 ? found : dayTotalIssues(events, now, schedule, timing.sleepMaxDayHours)
  return issues.sort((a, b) => b.at - a.at)
}

/** The entries to mark in the Timeline. */
export const flaggedIds = (issues: SleepIssue[]): Set<string> => new Set(issues.flatMap((i) => i.eventIds))
