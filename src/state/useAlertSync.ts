import { Capacitor } from '@capacitor/core'
import { useEffect, useRef } from 'react'
import { syncNapNotifications, watchWebAlerts } from '../notifications'
import type { AppStateStore } from './appState.model'
import type { AlertSyncSources } from './alerts.model'
import { startWebRearm, syncScheduledAlerts } from './alerts'
import { useAppSelector } from './useAppState'

const ALERTS_NOT_UPDATED_TOAST = 'Alerts could not be updated. They will be tried again.'

/** Keeps the phone's scheduled alerts in step with the app; waits for the alert settings to load first. */
export function useAlertSync(appState: AppStateStore, sources: AlertSyncSources): void {
  const settingsLoaded = useAppSelector(appState, (s) => s.alertSettingsLoaded)
  const reminders = useAppSelector(appState, (s) => s.reminders)
  const notifAccess = useAppSelector(appState, (s) => s.notifAccess)
  const reminderList = useAppSelector(appState, (s) => s.reminderList)
  const { baby, events, appointments, schedule, on, briefingTime, nightBriefingTime, todaySummary, tonight, logGapSetting, timing, trackers, trackerTimers, courses, babyNames, visitsRead } = sources
  const loaded = settingsLoaded && visitsRead
  const resync = useRef<() => void>(() => undefined)

  useEffect(() => {
    const run = () =>
      syncScheduledAlerts(
        {
          loaded,
          reminders,
          notifAccess,
          reminderList,
          baby,
          events,
          appointments,
          at: Date.now(),
          schedule,
          on,
          briefingTime,
          nightBriefingTime,
          todaySummary,
          tonight,
          logGapSetting,
          timing,
          trackers,
          trackerTimers,
          courses,
          babyNames,
        },
        syncNapNotifications,
        () => appState.setToast({ text: ALERTS_NOT_UPDATED_TOAST }),
      )
    resync.current = run
    run()
  }, [
    appState,
    loaded,
    reminders,
    notifAccess,
    reminderList,
    baby,
    events,
    appointments,
    schedule,
    on,
    briefingTime,
    nightBriefingTime,
    todaySummary,
    tonight,
    logGapSetting,
    timing,
    trackers,
    trackerTimers,
    courses,
    babyNames,
  ])

  // Native alarms ring on their own; a page timer only reaches alerts armed within its window, so web re-syncs.
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return undefined
    return startWebRearm({ resync: () => resync.current(), watch: watchWebAlerts })
  }, [])
}
