import { addDays } from '../domain/analytics'
import { ALL_FILTER } from '../domain/choices'
import type { BabyEvent } from '../domain/events'
import { sleepSessions, type SleepSession } from '../domain/summary'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import type { TimingConfig } from '../domain/timingConfig.model'
import type { DayMapMarks, MapTickStyle, TimelineFilter, TimelineItem } from './timelineItems.model'

const HOURS_PER_DAY = 24

const HOUR_MS = 3_600_000
const MINUTE_MS = 60_000
const PERCENT = 100

function sleepItems(sessions: SleepSession[], sleepEvents: BabyEvent[], day: number, now: number, wakeWindowMaxMs: number): TimelineItem[] {
  const next = addDays(day, 1)
  const out: TimelineItem[] = []
  let prevEnd: number | undefined
  for (const s of sessions) {
    const end = s.end
    if (s.start < next && (end ?? now) >= day) {
      const own = sleepEvents.filter((e) => e.at === s.start || e.at === end)
      out.push({ type: 'sleep', at: s.start, start: s.start, end, events: own })
      if (prevEnd !== undefined && s.start - prevEnd < wakeWindowMaxMs && prevEnd >= day) {
        out.push({ type: 'wake', at: prevEnd + 1, minutes: Math.round((s.start - prevEnd) / MINUTE_MS) })
      }
    }
    prevEnd = end
  }
  return out
}

/** Every sleep, wake window and entry that touches the day, newest first. */
export function buildDayItems(
  events: BabyEvent[],
  day: number,
  now: number,
  timing: Pick<TimingConfig, 'wakeWindowMaxHours'> = DEFAULT_TIMING_CONFIG,
): TimelineItem[] {
  const next = addDays(day, 1)
  const sessions = sleepSessions(events)
  const sleepEvents = events.filter((e) => e.kind === 'sleep')
  const paired = new Set(sleepEvents.filter((e) => sessions.some((s) => s.start === e.at || s.end === e.at)).map((e) => e.id))
  // A wake-up with no fell-asleep is in no session, so it would be hidden; it is shown so it can be fixed.
  const entries: TimelineItem[] = events
    .filter((e) => !(e.kind === 'sleep' && paired.has(e.id)) && e.at >= day && e.at < next)
    .map((e) => ({ type: 'event', at: e.at, event: e }))
  return [...sleepItems(sessions, sleepEvents, day, now, timing.wakeWindowMaxHours * HOUR_MS), ...entries].sort((a, b) => b.at - a.at)
}

/** Places a 24-hour map label at its hour: `--at` is the fraction of the day, 0 at the left edge and 1 at the right. */
export function mapTickStyle(hour: string): MapTickStyle {
  return { '--at': Number(hour) / HOURS_PER_DAY }
}

/** The selected filter while it is still offered; once its pill is hidden, 'all'. */
export function visibleFilter(filter: TimelineFilter, offered: readonly TimelineFilter[]): TimelineFilter {
  return offered.includes(filter) ? filter : ALL_FILTER
}

/** Keeps the items a filter pill asks for. */
export function filterItems(items: TimelineItem[], filter: TimelineFilter): TimelineItem[] {
  return items.filter((i) => {
    if (filter === 'all') return true
    if (filter === 'sleep') return i.type === 'sleep' || i.type === 'wake'
    if (i.type !== 'event') return false
    if (filter === 'activity') return i.event.kind === 'activity' || i.event.kind === 'track' || i.event.kind === 'pump'
    return i.event.kind === filter
  })
}

/** Where sleeps, feeds, diapers and the now line fall on the 24-hour map. */
export function buildDayMap(events: BabyEvent[], day: number, now: number, today: number): DayMapMarks {
  const next = addDays(day, 1)
  const span = next - day
  const pct = (ms: number) => ((Math.min(Math.max(ms, day), next) - day) / span) * PERCENT
  const inDay = (e: BabyEvent, kind: BabyEvent['kind']) => e.kind === kind && e.at >= day && e.at < next
  return {
    sleeps: sleepSessions(events)
      .filter((s) => s.start < next && (s.end ?? now) > day)
      .map((s) => ({ left: pct(s.start), width: pct(s.end ?? now) - pct(s.start), key: s.start })),
    feeds: events.filter((e) => inDay(e, 'feed')).map((e) => ({ left: pct(e.at), key: e.id })),
    diapers: events.filter((e) => inDay(e, 'diaper')).map((e) => ({ left: pct(e.at), key: e.id })),
    now: day === today ? pct(now) : undefined,
  }
}
