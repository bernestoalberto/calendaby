import type { ReactNode } from 'react'
import type { Appointment } from '../domain/appointments'
import type { AgendaItem, VisitSplit } from '../domain/calendar.model'
import type { VisitNote } from '../domain/visitNotes.model'
import type { VisitPrep } from '../domain/visitPrep'
import type { FollowUpSuggestionsProps } from './followUpForm.model'
import type { NoteDraftEvent, VisitTarget } from './visitNoteDraft.model'

export interface CalendarProps {
  signedIn: boolean
  now: number
  visits: VisitSplit
  /** What to expect and the plan for each appointment, by appointment id. */
  prep: Record<string, VisitPrep>
  busy: boolean
  error?: string
  googleConnected?: boolean
  /** Tells one signed-in account from the next, so its Wider health search state never carries over. */
  accountKey?: string
  onConnectGoogle?: () => void
  /** Reads Gmail now; also runs once after the wider search is turned on. */
  onSync: () => void
  onDecide: (id: string, status: 'confirmed' | 'dismissed') => void
  /** The active child: switching child starts the notes card over, so a draft never saves to the wrong one. */
  childId: string
  visitNotes: readonly VisitNote[]
  onSaveVisitNote: (draft: NoteDraftEvent, id?: string) => Promise<string | undefined>
  requestFollowUps?: FollowUpSuggestionsProps['request']
  onAddReminder?: FollowUpSuggestionsProps['onAdd']
  reminderRing?: FollowUpSuggestionsProps['ringState']
}

/** One line of any list on the screen: an email still to decide on, or something with a date. */
export interface VisitRowProps {
  item: Pick<Appointment, 'title' | 'startsAt' | 'provider'> & Partial<Pick<AgendaItem, 'allDay' | 'clash'>>
  now: number
  prep?: VisitPrep
  /** Where the item came from, when the list around it does not say. */
  source?: string
  /** The buttons or badge at the end of the row. */
  end: ReactNode
  /** Shown under the text. */
  children?: ReactNode
}

export type ConnectCardProps = Pick<CalendarProps, 'busy' | 'onConnectGoogle'>

export interface WhoBadgeProps {
  visit: Pick<Appointment, 'who'>
}

export interface PendingRowProps extends Pick<VisitRowProps, 'now' | 'prep' | 'source'>, Pick<CalendarProps, 'onDecide'> {
  item: Appointment
}

export interface EventRowProps extends Pick<VisitRowProps, 'now'> {
  item: AgendaItem
}

export interface AppointmentRowProps extends EventRowProps, Pick<VisitRowProps, 'prep'> {
  onAddNote: (visit: VisitTarget) => void
}
