import type { Appointment } from './appointments.js'
import type { AgendaItem, CalendarEvent, VisitSplit } from './calendar.model.js'
import type { SleepForecast, FeedForecast } from './predictions.model.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

const HOUR = 3_600_000
const DEFAULT_VISIT = HOUR
const DEFAULT_NAP_MIN = 60

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd
}

function clockText(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/**
 * Appointments (not dismissed, with a time) merged with calendar events, soonest first,
 * each timed item flagged when it lands on the predicted nap or next feed.
 */
export function buildAgenda(
  appointments: Appointment[],
  events: CalendarEvent[],
  sleep: SleepForecast | undefined,
  feed: FeedForecast | undefined,
  now: number,
  timing: Pick<TimingConfig, 'calendarMarginMin'> = DEFAULT_TIMING_CONFIG,
): AgendaItem[] {
  const feedMargin = timing.calendarMarginMin * 60_000
  const items: AgendaItem[] = []
  for (const a of appointments) {
    if (a.status === 'dismissed' || a.startsAt === undefined) continue
    items.push({
      id: a.id,
      title: a.title,
      startsAt: a.startsAt,
      endsAt: a.endsAt ?? a.startsAt + DEFAULT_VISIT,
      allDay: false,
      source: 'appointment',
      status: a.status,
      health: a.health,
      who: a.who,
    })
  }
  for (const e of events) items.push({ ...e, source: 'calendar' })

  const napAt = sleep?.nap?.nextNapAt
  const napEnd = napAt === undefined ? undefined : napAt + (sleep?.usualNapMin ?? DEFAULT_NAP_MIN) * 60_000
  const feedAt = feed?.nextFeedAt

  return items
    .filter((i) => i.endsAt > now)
    .map((i) => {
      if (i.allDay) return i
      if (napAt !== undefined && napEnd !== undefined && overlaps(i.startsAt, i.endsAt, napAt, napEnd)) {
        return { ...i, clash: `Overlaps the predicted nap around ${clockText(napAt)}` }
      }
      if (feedAt !== undefined && overlaps(i.startsAt, i.endsAt, feedAt - feedMargin, feedAt + feedMargin)) {
        return { ...i, clash: `Close to the next feed around ${clockText(feedAt)}` }
      }
      return i
    })
    .sort((a, b) => a.startsAt - b.startsAt)
}

/** Shown unless the server said it is not a health visit; the parent's own yes always wins over an old flag. */
export function isHealthVisit(visit: Pick<AgendaItem, 'status' | 'health'>): boolean {
  return visit.status === 'confirmed' || visit.health !== false
}

/** Parts the health visits from everything else, for the Visits screen. */
export function splitVisits(appointments: readonly Appointment[], agenda: readonly AgendaItem[]): VisitSplit {
  const pending = appointments.filter((a) => a.status === 'proposed' || a.status === 'review')
  return {
    pending: pending.filter((a) => isHealthVisit(a)),
    agenda: agenda.filter((i) => isHealthVisit(i)),
    hiddenPending: pending.filter((a) => !isHealthVisit(a)),
    hiddenEvents: agenda.filter((i) => i.source === 'calendar' && !isHealthVisit(i)),
  }
}
