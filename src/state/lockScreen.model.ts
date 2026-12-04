import type { LockScreenSource } from '../notifications.model'
import type { AppStateStore } from './appState.model'

/** The store calls the lock screen choice needs. */
export interface LockScreenSettingStore extends LockScreenSource {
  setSetting(key: string, value: string): Promise<void>
}

export interface LockScreenChoiceDeps {
  store: LockScreenSettingStore
  state: Pick<AppStateStore, 'getSnapshot' | 'setLockScreen' | 'setLockScreenRetry' | 'setToast'>
  /** Reschedules under the new policy; `stricter` also clears delivered alerts. */
  reschedule(stricter: boolean): Promise<void>
}
