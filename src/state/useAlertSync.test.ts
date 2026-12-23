import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import { parseLogGap } from '../domain/logReminder'
import { parseSchedule } from '../domain/schedule'
import type { AlertSyncSources } from './alerts.model'
import { createAppStateStore } from './appStateStore'
import { useAlertSync } from './useAlertSync'

const sync = vi.hoisted(() => vi.fn(async () => undefined))

// No DOM here: effects run at once, so calling the hook is one render.
vi.mock('react', () => ({
  useEffect: (effect: () => unknown) => void effect(),
  useRef: (current: unknown) => ({ current }),
  useSyncExternalStore: (_subscribe: unknown, read: () => unknown) => read(),
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock('../notifications', () => ({ syncNapNotifications: sync, watchWebAlerts: vi.fn() }))

const sources = (visitsRead: boolean): AlertSyncSources => ({
  visitsRead,
  baby: 'Mia',
  events: [],
  appointments: [],
  schedule: parseSchedule({}),
  on: () => false,
  briefingTime: '08:00',
  tonight: undefined,
  logGapSetting: parseLogGap(undefined),
  timing: DEFAULT_TIMING_CONFIG,
})

beforeEach(() => sync.mockClear())

describe('useAlertSync', () => {
  it.each([
    { settingsLoaded: true, visitsRead: false, syncs: 0 },
    { settingsLoaded: false, visitsRead: true, syncs: 0 },
    { settingsLoaded: true, visitsRead: true, syncs: 1 },
  ])('settings loaded $settingsLoaded, saved visits read $visitsRead: $syncs syncs', ({ settingsLoaded, visitsRead, syncs }) => {
    const appState = createAppStateStore()
    if (settingsLoaded) appState.markAlertSettingsLoaded()
    useAlertSync(appState, sources(visitsRead))
    expect(sync).toHaveBeenCalledTimes(syncs)
  })
})
