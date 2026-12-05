import type { Appointment } from './appointments.js'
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

/**
 * Reminders for confirmed appointments: the day before, two hours before (with what the baby's rhythm
 * says about the slot and when they last ate), and when it is time to leave.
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
    const where = a.location ? ` at ${a.location}` : ''

    if (start - 24 * HOUR > now) {
      out.push({
        id: appointmentAlertId(a.id, 0),
        at: start - 24 * HOUR,
        title: `Tomorrow: ${a.title}`,
        body: `${baby} has an appointment at ${clockText(start)}${where}.`,
        kind: 'visit-day-before',
      })
    }
    if (start - 2 * HOUR > now) {
      const clash = clashes.get(a.id)
      const clashText = clash ? `${clash}. ` : ''
      const fed = lastFeed ? ` Last fed ${formatMinutes(Math.round((now - lastFeed) / 60_000))} ago.` : ''
      out.push({
        id: appointmentAlertId(a.id, 1),
        at: start - 2 * HOUR,
        title: `In 2 hours: ${a.title}`,
        body: `${clockText(start)}${where}. ${clashText}Pack the diaper bag and plan a feed before leaving.${fed}`,
        kind: 'visit-soon',
      })
    }
    if (start - leaveLeadMs > now) {
      out.push({
        id: appointmentAlertId(a.id, 2),
        at: start - leaveLeadMs,
        title: `Time to leave: ${a.title}`,
        body: `${baby}'s appointment is at ${clockText(start)}${where}.`,
        kind: 'visit-leave',
      })
    }
  }
  return out
}
