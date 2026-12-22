import type { SleepPair } from './summary.model.js'
import type { BabyEvent } from './events.js'
import { atMinute, countDayStart, isDaytime, type Schedule } from './schedule.js'

export interface DaySummary {
  feeds: number
  feedMl: number
  sleepMinutes: number
  daySleepMinutes: number
  nightSleepMinutes: number
  naps: number
  wet: number
  dirty: number
  changes: number
  tummyMinutes: number
  pumpMl: number
}

export function overlap(a: number, b: number, from: number, to: number): number {
  return Math.max(0, Math.min(b, to) - Math.max(a, from))
}

function addDiaper(s: DaySummary, contents: 'wet' | 'dirty' | 'both'): void {
  s.changes++
  if (contents !== 'dirty') s.wet++
  if (contents !== 'wet') s.dirty++
}

function addWakeEvent(s: DaySummary, e: BabyEvent): void {
  if (e.kind === 'activity' && e.type === 'tummy') s.tummyMinutes += e.durationMin ?? 0
  else if (e.kind === 'pump') s.pumpMl += e.amountMl ?? 0
  else if (e.kind === 'feed') {
    s.feeds++
    s.feedMl += e.amountMl ?? 0
  } else if (e.kind === 'diaper') addDiaper(s, e.contents)
}

/** Milliseconds of [start, end) that fall in day hours, over every calendar day the span touches. */
function daylightOverlap(start: number, end: number, schedule: Schedule): number {
  const first = new Date(start)
  first.setHours(0, 0, 0, 0)
  let total = 0
  for (let day = first.getTime(); day < end; ) {
    total += overlap(start, end, atMinute(day, schedule.dayStartMin), atMinute(day, schedule.nightStartMin))
    const next = new Date(day)
    next.setDate(next.getDate() + 1)
    day = next.getTime()
  }
  return total
}

/** Totals since the counted day began (local midnight unless a count-from time is set). Sleep that started before midnight counts from midnight. */
export function summarizeDay(events: BabyEvent[], now: Date, schedule: Schedule): DaySummary {
  const to = now.getTime()
  const from = countDayStart(to, schedule)
  const s: DaySummary = {
    feeds: 0,
    feedMl: 0,
    sleepMinutes: 0,
    daySleepMinutes: 0,
    nightSleepMinutes: 0,
    naps: 0,
    wet: 0,
    dirty: 0,
    changes: 0,
    tummyMinutes: 0,
    pumpMl: 0,
  }

  const upToNow = events.filter((e) => e.at <= to)
  for (const e of upToNow) {
    if (e.kind !== 'sleep' && e.at >= from) addWakeEvent(s, e)
  }

  let dayMin = 0
  let nightMin = 0
  for (const session of sleepSessions(upToNow)) {
    const segStart = Math.max(session.start, from)
    const segEnd = Math.min(session.end ?? to, to)
    if (segEnd > segStart) {
      const dayMs = daylightOverlap(segStart, segEnd, schedule)
      dayMin += dayMs / 60_000
      nightMin += (segEnd - segStart - dayMs) / 60_000
    }
    if (session.start >= from && isDaytime(session.start, schedule)) s.naps++
  }

  s.daySleepMinutes = Math.round(dayMin)
  s.nightSleepMinutes = Math.round(nightMin)
  s.sleepMinutes = s.daySleepMinutes + s.nightSleepMinutes
  return s
}

export function formatMinutes(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = Math.round(mins % 60)
  if (!h) return `${m}m`
  return m ? `${h}h ${m}m` : `${h}h`
}

export interface SleepSession {
  start: number
  end?: number
}

/** Pairs sleep starts with the next end. An end with no start before it is ignored. */
export function sleepPairs(events: BabyEvent[]): SleepPair[] {
  const out: SleepPair[] = []
  let open: SleepPair | undefined
  for (const e of [...events].sort((a, b) => a.at - b.at)) {
    if (e.kind !== 'sleep') continue
    if (e.phase === 'start') {
      open = { start: e }
      out.push(open)
    } else if (open) {
      open.end = e
      open = undefined
    }
  }
  return out
}

/** The same pairs as times only; a session with no end is still open. */
export function sleepSessions(events: BabyEvent[]): SleepSession[] {
  return sleepPairs(events).map(({ start, end }) => (end ? { start: start.at, end: end.at } : { start: start.at }))
}
