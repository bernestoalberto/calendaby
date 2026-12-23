import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Appointment } from '../domain/appointments'
import type { AgendaItem, VisitSplit } from '../domain/calendar.model'
import { Calendar } from './Calendar'
import type { CalendarProps } from './calendar.model'

const NOW = Date.parse('2026-10-23T08:00:00Z')
const HOUR = 3_600_000
const NONE: VisitSplit = { pending: [], agenda: [], hiddenPending: [], hiddenEvents: [] }
const TOUR_TARGET = 'data-tour="health-filter"'
const noop = () => undefined

const checkup: AgendaItem = { id: 'c1', title: 'Checkup', startsAt: NOW + HOUR, endsAt: NOW + 2 * HOUR, allDay: false, source: 'appointment', status: 'confirmed' }
const standup: AgendaItem = { ...checkup, id: 'e1', title: 'Standup', source: 'calendar', status: undefined, health: false, clash: 'Close to the next feed' }
const timed: Appointment = { id: 'p1', title: 'Vet visit', startsAt: NOW + HOUR, status: 'proposed', health: false }
const untimed: Appointment = { id: 'p2', title: 'Vet call', status: 'review', health: false }

function render(visits: Partial<VisitSplit>, extra: Partial<CalendarProps> = {}) {
  return renderToStaticMarkup(
    <Calendar
      signedIn
      now={NOW}
      visits={{ ...NONE, ...visits }}
      prep={{}}
      busy={false}
      onSync={noop}
      onDecide={noop}
      childId="baby"
      visitNotes={[]}
      onSaveVisitNote={() => Promise.resolve(undefined)}
      {...extra}
    />,
  )
}

describe('Calendar', () => {
  it('shows only the health visits, with nothing extra when none is hidden', () => {
    const html = render({ agenda: [checkup] })
    expect(html).toContain('Checkup')
    expect(html).not.toContain('Found in your email')
    expect(html).not.toContain('Other events')
  })

  it('lists found emails that are health visits with named buttons', () => {
    const html = render({ pending: [{ ...timed, title: 'Dr. Lee', health: true }] })
    expect(html).toContain('Found in your email')
    expect(html).toContain('aria-label="Confirm Dr. Lee"')
    expect(html).toContain('aria-label="Dismiss Dr. Lee"')
  })

  it('keeps the rest in a closed Other events list, with Confirm only when there is a time', () => {
    const html = render({ agenda: [checkup], hiddenPending: [timed, untimed], hiddenEvents: [standup] })
    const others = html.slice(html.indexOf('<details class="card other-events"'))
    expect(others).toMatch(/^<details class="card other-events"><summary>Other events \(3\)<\/summary>/)
    expect(others).toContain('aria-label="Confirm Vet visit"')
    expect(others).toContain('aria-label="Dismiss Vet visit"')
    expect(others).not.toContain('aria-label="Confirm Vet call"')
    expect(others).toContain('aria-label="Dismiss Vet call"')
    expect(others).toContain('Close to the next feed')
    expect(html).not.toContain('Found in your email')
    expect(html.split('Standup')).toHaveLength(2)
  })

  it('says which other events came from email, and only there', () => {
    const html = render({ pending: [{ ...timed, id: 'p3', title: 'Dr. Lee', health: true }], hiddenPending: [timed], hiddenEvents: [standup] })
    expect(html.split('From your email')).toHaveLength(2)
    expect(html.indexOf('From your email')).toBeGreaterThan(html.indexOf('Vet visit'))
  })

  it('says whether the next two weeks are empty or only hold other events', () => {
    expect(render({})).toContain('Nothing in the next two weeks.')
    const hidden = render({ hiddenEvents: [standup] })
    expect(hidden).toContain('No health appointments in the next two weeks. See Other events below.')
    expect(hidden).not.toContain('Nothing in the next two weeks.')
  })

  it.each([
    [undefined, 'Baby'],
    ['baby', 'Baby'],
    ['caregiver', 'Caregiver'],
    ['unknown', 'Health'],
  ] as const)('badges a visit for %s as %s, with Add note only for the baby', (who, badge) => {
    const html = render({ agenda: [{ ...checkup, who }] })
    expect(html).toContain(`>${badge}</`)
    expect(html).not.toContain('>Doctor<')
    expect(html.includes('aria-label="Add note for Checkup"')).toBe(badge === 'Baby')
  })

  it.each([
    [undefined, 'Baby'],
    ['baby', 'Baby'],
    ['caregiver', 'Caregiver'],
    ['unknown', 'Health'],
  ] as const)('says who a found email is for (%s: %s) in both lists', (who, badge) => {
    const found = render({ pending: [{ ...timed, title: 'Dr. Lee', health: true, who }] })
    expect(found).toContain(`>${badge}</span>`)
    const hidden = render({ hiddenPending: [{ ...untimed, who }] })
    expect(hidden.slice(hidden.indexOf('<details'))).toContain(`>${badge}</span>`)
    expect(hidden).toContain('From your email')
  })

  it('offers the wider health search only when signed in with Google connected', () => {
    const heading = 'Wider health search'
    expect(render({}, { googleConnected: true })).toContain(heading)
    expect(render({}, { googleConnected: false, onConnectGoogle: noop })).not.toContain(heading)
    expect(render({})).not.toContain(heading)
    expect(render({}, { signedIn: false, googleConnected: true })).not.toContain(heading)
  })

  it('has the tour target signed in and signed out', () => {
    expect(render({})).toContain(TOUR_TARGET)
    expect(render({}, { signedIn: false })).toContain(TOUR_TARGET)
  })
})
