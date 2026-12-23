import { isoWithOffset } from '../agents/remote'
import type { Appointment } from '../domain/appointments'
import { readStoredAppointments, serializeAppointments } from './alertSettingsLoad'
import { evaluateAppointmentAnnounce } from './backgroundGates'
import type { VisitsSession, VisitsSessionOptions, VisitsState } from './visits.model'

export const GMAIL_CHECK_MS = 30 * 60_000
const CALENDAR_AHEAD_MS = 14 * 24 * 3_600_000
const APPOINTMENTS_KEY = 'appointments'
const CALENDAR_ERROR = "Couldn't load your calendar"
const GMAIL_ERROR = "Couldn't read Gmail"
const CONNECT_ERROR = 'Could not connect Gmail.'
const EMPTY: VisitsState = { appointments: [], calEvents: [], listRead: false, calBusy: false, googleConnected: false, connecting: false }

const withReason = (what: string, err: unknown): string => (err instanceof Error ? `${what} (${err.message}).` : `${what}.`)
const idsOf = (list: readonly Appointment[]): Set<string> => new Set(list.map((a) => a.id))

/** One account's appointments, calendar and Gmail sync. Another account gets a new session, so nothing carries over. */
export function visitsSession({ accountId, api, store, appState, baby, notify, cancelVisitAlerts, now }: VisitsSessionOptions): VisitsSession {
  let state = EMPTY
  let stopped = false
  let fetched = false
  /** Appointment ids this phone has already shown, so only new email finds trigger a notification. */
  let seen: Set<string> | undefined
  let lastGmailCheck: number | undefined
  const listeners = new Set<() => void>()

  function show(patch: Partial<VisitsState>) {
    if (stopped) return
    state = { ...state, ...patch }
    for (const listener of listeners) listener()
  }

  /** Stores a fresh list; when the email check found new ones and nobody is looking at the list, says so. */
  function receive(list: Appointment[], announce: boolean) {
    if (stopped) return
    const { alertSettingsLoaded: loaded, reminders, notifAccess: access } = appState.getSnapshot()
    const decision = evaluateAppointmentAnnounce({ loaded, seen, list, announce, reminders, access, baby: baby() })
    fetched = true
    show({ appointments: list })
    if (accountId) void store.setSetting(APPOINTMENTS_KEY, serializeAppointments(accountId, list))
    if (!decision) return
    seen = decision.nextSeen
    if (decision.notification) void notify(decision.notification.title, decision.notification.body)
  }

  async function fetchAppointments(announce: boolean) {
    receive(await api.listAppointments(), announce)
  }

  async function loadCalendar() {
    if (stopped) return
    const from = now()
    try {
      await Promise.all([
        fetchAppointments(false),
        api.listCalendar({ from, to: from + CALENDAR_AHEAD_MS }).then((calEvents) => show({ calEvents })),
      ])
      show({ calError: undefined })
    } catch (err) {
      show({ calError: withReason(CALENDAR_ERROR, err) })
    }
  }

  const importGmail = () => api.importAppointments(isoWithOffset(new Date(now())))

  async function syncGmail() {
    if (stopped) return
    show({ calBusy: true })
    try {
      await importGmail()
      await loadCalendar()
    } catch (err) {
      show({ calError: withReason(GMAIL_ERROR, err) })
    } finally {
      show({ calBusy: false })
    }
  }

  const googleFailed = (err: unknown) => show({ connectError: err instanceof Error ? err.message : CONNECT_ERROR })

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    start() {
      stopped = false
    },
    stop() {
      stopped = true
    },
    async loadSaved() {
      if (stopped) return
      const { list, saved, otherOwner } = readStoredAppointments(await store.getSetting(APPOINTMENTS_KEY), accountId)
      if (stopped) return
      // Before the list counts as read, so this account's own alerts are synced after the cancel.
      if (otherOwner && !fetched) void cancelVisitAlerts()
      // With no usable saved list the first list fetched becomes the starting point, so nothing old is announced.
      if (saved) seen ??= idsOf(list)
      show(fetched ? { listRead: true } : { appointments: list, listRead: true })
    },
    async loadGoogleStatus() {
      // Unknown reads as not connected, and the screen then offers Connect Gmail.
      const status = await api.googleStatus().catch(() => undefined)
      if (status?.connected) show({ googleConnected: true, googleEmail: status.email })
    },
    async refresh(connected) {
      if (connected && appState.getSnapshot().tab === 'calendar') await loadCalendar()
      // Offline: the saved list stays on screen.
      else await fetchAppointments(true).catch(() => undefined)
    },
    syncGmail,
    async checkGmail() {
      if (stopped || (lastGmailCheck !== undefined && now() - lastGmailCheck < GMAIL_CHECK_MS)) return
      lastGmailCheck = now()
      const announce = appState.getSnapshot().tab !== 'calendar'
      try {
        await importGmail()
        if (!stopped) await fetchAppointments(announce)
      } catch (err) {
        // Not worth interrupting anyone: the Sync Gmail button on the Visits tab shows the same error when it matters.
        console.warn('Gmail check failed', err)
      }
    },
    async decide(id, status) {
      // The list fetched next shows whether the decision was stored.
      await api.setStatus(id, status).catch(() => undefined)
      await loadCalendar()
    },
    async connect(open) {
      show({ connecting: true, connectError: undefined })
      try {
        await open()
      } catch (err) {
        googleFailed(err)
      } finally {
        show({ connecting: false })
      }
    },
    async googleReturned({ connected, email }) {
      // Counts as the quiet check, which being connected would otherwise start beside this sync.
      if (connected) lastGmailCheck = now()
      show({ googleConnected: connected, googleEmail: email, connectError: undefined, calError: undefined })
      if (connected) await syncGmail()
    },
    googleFailed,
  }
}
