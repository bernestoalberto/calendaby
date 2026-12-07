import type { Tab } from '../app.model'
import type { AppState, AppStateListener, AppStateStore, SheetId } from './appState.model'

const DEFAULT_STATE: AppState = {
  tab: 'today',
  deleting: false,
  toast: null,
  sheet: null,
  sleepPrompt: null,
  editing: null,
  reminders: false,
  reminderList: [],
  // Save and delete wait for the stored list, so a new reminder never picks a slot that is already taken.
  reminderListLoaded: false,
  notifAccess: 'prompt',
  alertSettingsLoaded: false,
  // Fail closed until the stored choice is read.
  lockScreen: 'off',
  lockScreenRetry: false,
}

/** Sync is allowed only when signed in and not erasing data. */
export function canSync(state: Pick<AppState, 'deleting'>, signedIn: boolean | undefined): boolean {
  return signedIn === true && !state.deleting
}

/** Lightweight external store for React's `useSyncExternalStore`. Selectors read stored slices directly. */
export function createAppStateStore(initialTab: Tab = 'today', initialSheet: SheetId = null): AppStateStore {
  let state: AppState = { ...DEFAULT_STATE, tab: initialTab, sheet: initialSheet }
  const listeners = new Set<AppStateListener>()

  const update = (patch: Partial<AppState>) => {
    const next = { ...state, ...patch }
    if (Object.keys(patch).every((k) => Object.is(state[k as keyof AppState], next[k as keyof AppState]))) return
    state = next
    for (const listener of listeners) listener()
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    setTab: (tab) => update({ tab }),
    beginDelete: () => update({ deleting: true }),
    endDelete: () => update({ deleting: false }),
    setToast: (toast) => update({ toast }),
    setSheet: (sheet) => update({ sheet }),
    setSleepPrompt: (sleepPrompt) => update({ sleepPrompt }),
    setEditing: (editing) => update({ editing }),
    setReminders: (reminders) => update({ reminders }),
    setReminderList: (reminderList) => update({ reminderList, reminderListLoaded: true }),
    setNotifAccess: (notifAccess) => update({ notifAccess }),
    markAlertSettingsLoaded: () => update({ alertSettingsLoaded: true }),
    setLockScreen: (lockScreen) => update({ lockScreen }),
    setLockScreenRetry: (lockScreenRetry) => update({ lockScreenRetry }),
  }
}
