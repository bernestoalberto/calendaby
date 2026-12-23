import type { VisitAlertContext, VisitAlertTexts } from './appointmentAlerts.model.js'
import { isBabyVisit, type Appointment } from './appointments.js'
import { buildAgenda } from './calendar.js'
import type { BabyEvent } from './events.js'
import type { NapAlert } from './notifications.model.js'
import { feedForecast, sleepForecast } from './predictions.js'
import type { Schedule } from './schedule.js'
import { formatMinutes } from './summary.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'

/** Legacy ids 1000..1059 cleaned up on reschedule; current appointment alerts hash into 200000..289999. */
export const APPT_ID_BASE = 1000
const MAX_APPOINTMENTS = 20
export const APPT_ID_COUNT = MAX_APPOINTMENTS * 3
export const APPT_HASH_BASE = 200_000
const APPT_HASH_SLOTS = 30_000

const HOUR = 3_600_000
const PRIVATE_DAY_BEFORE_TITLE = 'Appointment tomorrow'
const PRIVATE_SOON_TITLE = 'Appointment in 2 hours'
const PRIVATE_LEAVE_TITLE = 'Time to leave for an appointment'

/** True for every visit alert, from this or an older version. */
export const isVisitAlertId = (id: number): boolean =>
  (id >= APPT_HASH_BASE && id < APPT_HASH_BASE + APPT_HASH_SLOTS * 3) || (id >= APPT_ID_BASE && id < APPT_ID_BASE + APPT_ID_COUNT)

/** Deterministic positive notification id for one appointment and slot (0 = day before, 1 = 2h before, 2 = leave). */
export function appointmentAlertId(appointmentId: string, slot: 0 | 1 | 2): number {
  let hash = 2_166_136_261
  for (const ch of appointmentId) {
    hash ^= ch.codePointAt(0) ?? 0
    hash = Math.imul(hash, 16_777_619)
  }
  return APPT_HASH_BASE + ((hash >>> 0) % APPT_HASH_SLOTS) * 3 + slot
}

function clockText(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** For a caregiver's or unknown visit: the time and any clash, never the visit's details, the baby's name or a feed. */
function privateTexts(start: number, clash: string | undefined): VisitAlertTexts {
  const time = `${clockText(start)}.`
  return {
    dayBefore: { title: PRIVATE_DAY_BEFORE_TITLE, body: time },
    soon: { title: PRIVATE_SOON_TITLE, body: clash ? `${time} ${clash}.` : time },
    leave: { title: PRIVATE_LEAVE_TITLE, body: time },
  }
}

function babyTexts(a: Appointment, start: number, { baby, now, clash, lastFeed }: VisitAlertContext): VisitAlertTexts {
  const where = a.location ? ` at ${a.location}` : ''
  const clashText = clash ? `${clash}. ` : ''
  const fed = lastFeed ? ` Last fed ${formatMinutes(Math.round((now - lastFeed) / 60_000))} ago.` : ''
  return {
    dayBefore: { title: `Tomorrow: ${a.title}`, body: `${baby} has an appointment at ${clockText(start)}${where}.` },
    soon: {
      title: `In 2 hours: ${a.title}`,
      body: `${clockText(start)}${where}. ${clashText}Pack the diaper bag and plan a feed before leaving.${fed}`,
    },
    leave: { title: `Time to leave: ${a.title}`, body: `${baby}'s appointment is at ${clockText(start)}${where}.` },
  }
}

/**
 * Reminders for confirmed appointments: the day before, two hours before (with what the baby's rhythm
 * says about the slot and when they last ate), and when it is time to leave. Only a baby's visit is named.
 */
export function appointmentAlerts(
  baby: string,
  appointments: Appointment[],
  events: BabyEvent[],
  now: number,
  schedule: Schedule,
  timing: Pick<TimingConfig, 'visitLeaveLeadMin' | 'calendarMarginMin'> = DEFAULT_TIMING_CONFIG,
): NapAlert[] {
  const leaveLeadMs = timing.visitLeaveLeadMin * 60_000
  const upcoming = appointments
    .filter((a) => a.status === 'confirmed' && a.startsAt !== undefined && a.startsAt > now)
    .sort((a, b) => (a.startsAt ?? 0) - (b.startsAt ?? 0))
    .slice(0, MAX_APPOINTMENTS)

  const clashes = new Map(
    buildAgenda(upcoming, [], sleepForecast(events, now, schedule), feedForecast(events, now), now, timing).map((i) => [i.id, i.clash]),
  )
  const lastFeed = feedForecast(events, now)?.lastFeedAt

  const out: NapAlert[] = []
  for (const a of upcoming) {
    const start = a.startsAt ?? 0
    const clash = clashes.get(a.id)
    const texts = isBabyVisit(a) ? babyTexts(a, start, { baby, now, clash, lastFeed }) : privateTexts(start, clash)

    if (start - 24 * HOUR > now) {
      out.push({ id: appointmentAlertId(a.id, 0), at: start - 24 * HOUR, ...texts.dayBefore, kind: 'visit-day-before' })
    }
    if (start - 2 * HOUR > now) {
      out.push({ id: appointmentAlertId(a.id, 1), at: start - 2 * HOUR, ...texts.soon, kind: 'visit-soon' })
    }
    if (start - leaveLeadMs > now) {
      out.push({ id: appointmentAlertId(a.id, 2), at: start - leaveLeadMs, ...texts.leave, kind: 'visit-leave' })
    }
  }
  return out
}
