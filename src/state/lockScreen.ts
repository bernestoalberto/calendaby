import { LOCK_SCREEN_SETTING_KEY } from '../notificationPrivacy'
import type { LockScreenChoiceDeps, LockScreenSettingStore } from './lockScreen.model'
import type { AppState, AppStateStore } from './appState.model'

/** What a missing or unknown stored value means: the strictest choice (fail closed). */
const FALLBACK_CHOICE = 'off'
const NOT_UPDATED_TOAST = 'Your choice is saved, but alerts could not be updated yet. Tap Try again.'
const NOT_SAVED_TOAST = 'Your lock screen choice was not saved. Please try again.'

/** Selectors for useAppSelector, kept here so screens do not grow their own. */
export const selectLockScreen = (s: AppState): string => s.lockScreen
export const selectLockScreenRetry = (s: AppState): boolean => s.lockScreenRetry

/** Reads the stored choice into app state once the store is open. */
export function hydrateLockScreen(store: LockScreenSettingStore, state: Pick<AppStateStore, 'setLockScreen'>): void {
  state.setLockScreen(store.setting(LOCK_SCREEN_SETTING_KEY) ?? FALLBACK_CHOICE)
}

/** Higher sort is stricter; an unknown id counts as the strictest row, which is how the policy treats it. */
function strictness(store: LockScreenSettingStore, id: string): number {
  const rows = store.lockScreenChoices()
  return rows.find((r) => r.id === id)?.sort ?? Math.max(...rows.map((r) => r.sort))
}

/**
 * Saves a choice from the table, updates state and reschedules. A failed save keeps the old choice; a failed
 * reschedule keeps the new one and offers Try again, which clears delivered alerts again to be safe.
 */
export async function saveLockScreenChoice(next: string, { store, state, reschedule }: LockScreenChoiceDeps): Promise<void> {
  if (!store.lockScreenChoices().some((r) => r.id === next)) return
  const { lockScreen, lockScreenRetry } = state.getSnapshot()
  const stricter = lockScreenRetry || strictness(store, next) > strictness(store, lockScreen)
  try {
    await store.setSetting(LOCK_SCREEN_SETTING_KEY, next)
  } catch (err) {
    console.warn('Could not save the lock screen choice', err)
    state.setToast({ text: NOT_SAVED_TOAST })
    return
  }
  state.setLockScreen(next)
  try {
    await reschedule(stricter)
    state.setLockScreenRetry(false)
  } catch (err) {
    console.warn('Could not update alerts for the lock screen choice', err)
    state.setLockScreenRetry(true)
    state.setToast({ text: NOT_UPDATED_TOAST })
  }
}
