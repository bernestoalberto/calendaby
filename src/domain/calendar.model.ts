import type { Appointment } from './appointments.js'

export interface CalendarEvent {
  id: string
  title: string
  startsAt: number
  endsAt: number
  allDay: boolean
  /** The server's guess that this is a health visit; an older server does not send it. */
  health?: boolean
}

export interface AgendaItem extends CalendarEvent {
  source: 'appointment' | 'calendar'
  status?: Appointment['status']
  who?: Appointment['who']
  /** What the baby's rhythm says about this slot, if anything. */
  clash?: string
}

/** The Visits screen's lists. A hidden appointment is only in `hiddenPending`, even when it has a time. */
export interface VisitSplit {
  pending: Appointment[]
  agenda: AgendaItem[]
  hiddenPending: Appointment[]
  hiddenEvents: AgendaItem[]
}
