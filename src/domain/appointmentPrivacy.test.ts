import { describe, expect, it } from 'vitest'
import { DEFAULT_RED_FLAGS } from '../knowledge/red-flags.seed'
import { evaluateAppointmentAnnounce } from '../state/backgroundGates'
import { appointmentAlerts } from './appointmentAlerts'
import { Appointment, isBabyVisit, visitWho } from './appointments'
import { buildAgenda } from './calendar'
import type { BabyEvent } from './events'
import { proposalAlert } from './newProposals'
import { DEFAULT_SCHEDULE } from './schedule'
import { visitPrep } from './visitPrep'

const HOUR = 3_600_000
const MINUTE = 60_000
const WEEK_DAYS = 7
const now = new Date(2026, 9, 26, 10, 0).getTime()
const start = now + 48 * HOUR
const clock = new Date(start).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
const born = new Date(now - 17 * WEEK_DAYS * 24 * HOUR).toISOString().slice(0, 10)
const PRIVATE_TEXT = /Flu shot|Dr\. Secret|Hidden Street|Mia|Last fed|diaper|usually feeds/
const PRIVATE_WHO = ['caregiver', 'unknown'] as const
const BABY_WHO = ['baby', undefined] as const

const visit = (who: Appointment['who'], extra: Partial<Appointment> = {}): Appointment => ({
  id: 'gmail:1',
  title: 'Flu shot',
  provider: 'Dr. Secret',
  location: 'Hidden Street',
  startsAt: start,
  status: 'confirmed',
  who,
  ...extra,
})
const feeds: BabyEvent[] = Array.from(
  { length: 6 },
  (_, i) => ({ id: `f${i}`, kind: 'feed', at: now - (5 - i) * 150 * MINUTE, method: 'bottle', amountMl: 120, loggedBy: 'dad' }) as BabyEvent,
)
const alertsFor = (a: Appointment, events = feeds) => appointmentAlerts('Mia', [a], events, now, DEFAULT_SCHEDULE)
const text = (list: readonly { title: string; body: string }[]) => list.map(({ title, body }) => ({ title, body }))

describe('who an appointment is for', () => {
  const row = { id: 'gmail:1', title: 'Visit', status: 'proposed' }

  it('reads a row stored before who existed as the baby\'s', () => {
    const parsed = Appointment.parse(row)
    expect(parsed.who).toBeUndefined()
    expect(visitWho(parsed)).toBe('baby')
    expect(isBabyVisit(parsed)).toBe(true)
  })

  it('keeps a known value and turns anything else into unknown', () => {
    expect(Appointment.parse({ ...row, who: 'caregiver' }).who).toBe('caregiver')
    expect(Appointment.parse({ ...row, who: 'grandma' }).who).toBe('unknown')
    expect(Appointment.parse({ ...row, who: null }).who).toBe('unknown')
  })

  it('treats a value it does not know as private, even unparsed', () => {
    const odd = { who: 'grandma' } as unknown as Appointment
    expect(visitWho(odd)).toBe('unknown')
    expect(isBabyVisit(odd)).toBe(false)
  })

  it('carries who into the agenda', () => {
    expect(buildAgenda([visit('caregiver')], [], undefined, undefined, now)[0].who).toBe('caregiver')
  })
})

describe.each(PRIVATE_WHO)('%s visits stay private', (who) => {
  it('gives alerts only the time', () => {
    const alerts = alertsFor(visit(who))
    expect(text(alerts)).toEqual([
      { title: 'Appointment tomorrow', body: `${clock}.` },
      { title: 'Appointment in 2 hours', body: `${clock}.` },
      { title: 'Time to leave for an appointment', body: `${clock}.` },
    ])
    expect(JSON.stringify(text(alerts))).not.toMatch(PRIVATE_TEXT)
  })

  it('adds a clash line that names nobody', () => {
    // The next feed is predicted 150 minutes after the last one, which is now.
    const alerts = alertsFor(visit(who, { startsAt: now + 2.5 * HOUR }))
    const soon = alerts.find((a) => a.kind === 'visit-soon')
    expect(soon?.body).toMatch(/^\S+\s\S+\. Close to the next feed around \S+\s\S+\.$/)
    expect(JSON.stringify(text(alerts))).not.toMatch(PRIVATE_TEXT)
  })

  it('announces a find, alone or mixed with a baby visit, in neutral words', () => {
    const neutral = { title: 'Found appointments in your email', body: 'Open Visits to review them.' }
    expect(proposalAlert('Mia', [visit(who, { status: 'proposed' })])).toEqual(neutral)
    const list = [visit('baby', { status: 'proposed' }), visit(who, { id: 'gmail:2', status: 'review', startsAt: undefined })]
    const decision = evaluateAppointmentAnnounce({ loaded: true, seen: new Set(), list, announce: true, reminders: true, access: 'granted', baby: 'Mia' })
    expect(decision?.notification).toEqual(neutral)
  })

  it('prepares only the leave-by line, with no checkup facts', () => {
    const prep = visitPrep(visit(who), 'Mia', born, feeds, now, DEFAULT_RED_FLAGS)
    expect(prep.expect).toEqual([])
    expect(prep.plan).toHaveLength(1)
    expect(prep.plan[0]).toMatch(/^Leave by /)
    expect(JSON.stringify(prep)).not.toMatch(PRIVATE_TEXT)
  })
})

describe.each(BABY_WHO)('baby visits (who: %s) read as before', (who) => {
  it('keeps the alert text', () => {
    expect(text(alertsFor(visit(who), []))).toEqual([
      { title: 'Tomorrow: Flu shot', body: `Mia has an appointment at ${clock} at Hidden Street.` },
      { title: 'In 2 hours: Flu shot', body: `${clock} at Hidden Street. Pack the diaper bag and plan a feed before leaving.` },
      { title: 'Time to leave: Flu shot', body: `Mia's appointment is at ${clock} at Hidden Street.` },
    ])
    expect(alertsFor(visit(who))[1].body).toContain(' Last fed ')
  })

  it('keeps the email notification and the visit prep', () => {
    const found = proposalAlert('Mia', [visit(who, { status: 'proposed' })])
    expect(found.title).toBe('Found an appointment in your email')
    expect(found.body).toMatch(/^Flu shot \(.+\)\. Confirm it so Mia gets reminders\.$/)
    const prep = visitPrep(visit(who), 'Mia', born, feeds, now, DEFAULT_RED_FLAGS)
    expect(prep.expect.length).toBeGreaterThan(0)
    expect(prep.plan.join(' ')).toContain('Mia usually feeds')
  })
})
