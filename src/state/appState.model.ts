import type { BabyEvent } from '../domain/events'
import type { Reminder } from '../domain/reminders.model'
import type { SleepPhase } from '../domain/sleepWhen'
import type { NotificationAccess } from '../notifications.model'
import type { Tab, Toast } from '../app.model'

/**
 * Import boundary for `src/state/`:
 * Allowed: `react` (hooks only), `src/domain/*`, `src/knowledge/*`, `src/agents/*`, `src/notifications*`, `src/app.model.ts`, `src/state/*`.
 * Forbidden: `src/ui/*`, `src/shell/*` (UI depends on state, never the reverse).
 */

export type SheetId = 'handoff' | 'whatsNew' | 'trackers' | 'yearReview' | 'dashboard' | null

export type AppState = {
  readonly tab: Tab
  readonly deleting: boolean
  readonly toast: Toast | null
  readonly sheet: SheetId
  readonly sleepPrompt: SleepPhase | null
  readonly editing: BabyEvent[] | null
  readonly reminders: boolean
  /** The parent's saved reminders on this phone. */
  readonly reminderList: readonly Reminder[]
  /** True once `reminderList` holds what is stored; set by every `setReminderList`. */
  readonly reminderListLoaded: boolean
  readonly notifAccess: NotificationAccess
  readonly alertSettingsLoaded: boolean
  /** The lock_screen_choice id this phone uses for Android alerts. */
  readonly lockScreen: string
  /** The choice was saved but alerts were not updated; the control offers Try again. */
  readonly lockScreenRetry: boolean
}

export type AppStateListener = () => void

export interface AppStateStore {
  getSnapshot(): AppState
  subscribe(listener: AppStateListener): () => void
  setTab(tab: Tab): void
  beginDelete(): void
  endDelete(): void
  setToast(toast: Toast | null): void
  setSheet(sheet: SheetId): void
  setSleepPrompt(phase: SleepPhase | null): void
  setEditing(events: BabyEvent[] | null): void
  setReminders(on: boolean): void
  setReminderList(list: readonly Reminder[]): void
  setNotifAccess(access: NotificationAccess): void
  markAlertSettingsLoaded(): void
  setLockScreen(choice: string): void
  setLockScreenRetry(retry: boolean): void
}
