import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { callBackend } from '../agents/remote'
import { cancelVisitAlerts, notifyNow } from '../notifications'
import { useAppSelector } from './useAppState'
import type { UseVisitsOptions, VisitsApi } from './visits.model'
import { visitsSession } from './visitsSession'

const visitsApi: VisitsApi = {
  listAppointments: () => callBackend('listAppointments', {}),
  listCalendar: (range) => callBackend('listCalendar', range),
  importAppointments: (now) => callBackend('importAppointments', { now }),
  setStatus: (id, status) => callBackend('setAppointmentStatus', { id, status }),
  googleStatus: () => callBackend('googleStatus', {}),
}

/** Runs one visits session per account, and stops it when the account changes. */
export function useVisits({ store, appState, accountId, signedIn, hasGmail, calendarOn, latest, watchGoogle }: UseVisitsOptions) {
  const session = useMemo(
    () => visitsSession({ accountId, api: visitsApi, store, appState, baby: () => latest.current.baby, notify: notifyNow, cancelVisitAlerts, now: Date.now }),
    [accountId, store, appState, latest],
  )
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const settingsLoaded = useAppSelector(appState, (s) => s.alertSettingsLoaded)
  const tab = useAppSelector(appState, (s) => s.tab)
  const connected = hasGmail || state.googleConnected
  const canFetch = settingsLoaded && state.listRead && signedIn

  useEffect(() => {
    session.start()
    return session.stop
  }, [session])

  useEffect(() => {
    if (signedIn) void session.loadGoogleStatus()
  }, [session, signedIn])

  useEffect(
    () => watchGoogle((result) => void session.googleReturned(result), session.googleFailed),
    [session, watchGoogle],
  )

  useEffect(() => {
    if (canFetch) void session.refresh(connected)
  }, [session, canFetch, connected, tab])

  // When the app opens or returns to the front.
  useEffect(() => {
    if (!canFetch || !connected || !calendarOn) return
    const check = () => {
      if (document.visibilityState === 'visible') void session.checkGmail()
    }
    void session.checkGmail()
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [session, canFetch, connected, calendarOn])

  return { ...state, session, connected }
}
