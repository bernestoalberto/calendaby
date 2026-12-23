import { describe, expect, it } from 'vitest'
import type { Appointment } from './appointments'
import { buildAgenda, splitVisits } from './calendar'

const at = (hhmm: string) => Date.parse(`2026-10-23T${hhmm}:00Z`)
const now = at('08:00')
const visit = (id: string, start: string, status: Appointment['status'] = 'confirmed'): Appointment => ({
  id,
  title: 'Visit',
  startsAt: at(start),
  status,
})
const sleep = { nap: { wakeWindowMin: 90, nextNapAt: at('13:00') }, usualNapMin: 60 }

describe('buildAgenda', () => {
  it('merges appointments and calendar events, soonest first, dropping dismissed and finished ones', () => {
    const out = buildAgenda(
      [visit('a', '15:00'), visit('b', '09:00', 'dismissed'), visit('c', '07:00')],
      [{ id: 'e', title: 'Standup', startsAt: at('10:00'), endsAt: at('10:30'), allDay: false }],
      undefined,
      undefined,
      now,
    )
    expect(out.map((i) => [i.id, i.source])).toEqual([
      ['e', 'calendar'],
      ['a', 'appointment'],
    ])
  })

  it('flags items that land on the predicted nap or next feed', () => {
    const out = buildAgenda(
      [visit('nap', '13:30'), visit('feed', '16:10'), visit('free', '18:00')],
      [{ id: 'day', title: 'Holiday', startsAt: at('00:00'), endsAt: at('23:59'), allDay: true }],
      sleep,
      { intervalMin: 180, lastFeedAt: at('13:00'), nextFeedAt: at('16:00') },
      now,
    )
    const clash = Object.fromEntries(out.map((i) => [i.id, i.clash]))
    expect(clash.nap).toMatch(/predicted nap/)
    expect(clash.feed).toMatch(/next feed/)
    expect(clash.free).toBeUndefined()
    expect(clash.day).toBeUndefined()
  })

  it('uses calendarMarginMin when checking feed clashes', () => {
    const feed = { intervalMin: 180, lastFeedAt: at('06:00'), nextFeedAt: at('09:00') }
    const item = { id: 'v1', title: 'Checkup', startsAt: at('09:45'), endsAt: at('10:30'), allDay: false }
    expect(buildAgenda([], [item], undefined, feed, now)[0]?.clash).toBeUndefined()
    expect(buildAgenda([], [item], undefined, feed, now, { calendarMarginMin: 60 })[0]?.clash).toMatch(/next feed/)
  })
})

describe('splitVisits', () => {
  const split = (appointments: Appointment[], events: Parameters<typeof buildAgenda>[1] = []) => {
    const visits = splitVisits(appointments, buildAgenda(appointments, events, undefined, undefined, now))
    const ids = (list: readonly { id: string }[]) => list.map((i) => i.id)
    return { pending: ids(visits.pending), agenda: ids(visits.agenda), hiddenPending: ids(visits.hiddenPending), hiddenEvents: ids(visits.hiddenEvents) }
  }
  const event = (id: string, health?: boolean) => ({ id, title: 'Event', startsAt: at('10:00'), endsAt: at('10:30'), allDay: false, health })

  it('lists a hidden email with no time only among the hidden ones', () => {
    const review: Appointment = { id: 'r', title: 'Vet visit', status: 'review', health: false }
    expect(split([review])).toEqual({ pending: [], agenda: [], hiddenPending: ['r'], hiddenEvents: [] })
  })

  it('lists a hidden proposal with a time once', () => {
    const proposal = { ...visit('p', '15:00', 'proposed'), health: false }
    expect(split([proposal])).toEqual({ pending: [], agenda: [], hiddenPending: ['p'], hiddenEvents: [] })
  })

  it('shows a visit without the flag, from an older server or cache', () => {
    expect(split([visit('p', '15:00', 'proposed')], [event('e')])).toEqual({ pending: ['p'], agenda: ['e', 'p'], hiddenPending: [], hiddenEvents: [] })
  })

  it('never hides a visit the parent confirmed, even with an old flag', () => {
    expect(split([{ ...visit('c', '15:00'), health: false }])).toEqual({ pending: [], agenda: ['c'], hiddenPending: [], hiddenEvents: [] })
  })

  it('separates health events from the rest of the calendar and leaves dismissed visits out', () => {
    const dismissed = { ...visit('d', '15:00', 'dismissed'), health: false }
    expect(split([dismissed], [event('yes', true), event('no', false)])).toEqual({ pending: [], agenda: ['yes'], hiddenPending: [], hiddenEvents: ['no'] })
  })
})
