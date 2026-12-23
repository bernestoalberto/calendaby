import type { RefObject } from 'react'
import type { Appointment } from '../domain/appointments'
import type { CalendarEvent } from '../domain/calendar.model'
import type { GoogleConnectionResult } from '../googleConnect.model'
import type { AppStateStore } from './appState.model'

export interface VisitsState {
  readonly appointments: Appointment[]
  readonly calEvents: CalendarEvent[]
  /** True once this account's saved list was read; nothing is fetched and no alert is synced before that. */
  readonly listRead: boolean
  /** A Gmail sync the parent asked for is running. */
  readonly calBusy: boolean
  readonly calError?: string
  readonly googleConnected: boolean
  readonly googleEmail?: string
  readonly connecting: boolean
  readonly connectError?: string
}

/** The server calls behind the Visits tab. */
export interface VisitsApi {
  listAppointments: () => Promise<Appointment[]>
  listCalendar: (range: { from: number; to: number }) => Promise<CalendarEvent[]>
  importAppointments: (now: string) => Promise<unknown>
  setStatus: (id: string, status: VisitDecision) => Promise<unknown>
  googleStatus: () => Promise<{ connected: boolean; email?: string }>
}

type VisitDecision = 'confirmed' | 'dismissed'

interface VisitsStore {
  getSetting: (key: string) => Promise<string | undefined>
  setSetting: (key: string, value: string) => Promise<unknown>
}

export interface VisitsSessionOptions {
  /** Whose visits these are; undefined when signed out or not known, and then nothing is saved. */
  readonly accountId: string | undefined
  readonly api: VisitsApi
  readonly store: VisitsStore
  readonly appState: Pick<AppStateStore, 'getSnapshot'>
  /** The name of the baby on screen, for the notification. */
  readonly baby: () => string
  readonly notify: (title: string, body: string) => Promise<unknown>
  /** Removes the visit alerts of the account this phone was used with before. */
  readonly cancelVisitAlerts: () => Promise<void>
  readonly now: () => number
}

export interface VisitsSession {
  getSnapshot: () => VisitsState
  subscribe: (listener: () => void) => () => void
  /** Undoes `stop`: React's StrictMode runs an effect, its cleanup, and the effect again. */
  start: () => void
  /** Ignores every later answer: the account changed or the screen closed. */
  stop: () => void
  /** Reads the list saved on this device. Rejects when it cannot be read, so the caller can try again. */
  loadSaved: () => Promise<void>
  loadGoogleStatus: () => Promise<void>
  /** Fetches what the open tab needs. */
  refresh: (connected: boolean) => Promise<void>
  syncGmail: () => Promise<void>
  /** Reads Gmail without a tap, at most every 30 minutes. */
  checkGmail: () => Promise<void>
  decide: (id: string, status: VisitDecision) => Promise<void>
  connect: (open: () => Promise<void>) => Promise<void>
  googleReturned: (result: GoogleConnectionResult) => Promise<void>
  googleFailed: (err: unknown) => void
}

type WatchGoogleReturn = (onConnected: (result: GoogleConnectionResult) => void, onError: (err: unknown) => void) => () => void

export interface UseVisitsOptions {
  readonly store: VisitsStore
  readonly appState: AppStateStore
  readonly accountId: string | undefined
  readonly signedIn: boolean
  /** The account itself holds the Gmail permission (web sign-in). */
  readonly hasGmail: boolean
  /** The calendar feature is on. */
  readonly calendarOn: boolean
  readonly latest: RefObject<{ readonly baby: string }>
  /** Hears about a Google permission given in the system browser (Android). Must be the same function on every render. */
  readonly watchGoogle: WatchGoogleReturn
}
