import type { BabyEvent } from '../domain/events'
import type { SleepPhase } from '../domain/sleepWhen'
import type { NotificationAccess } from '../notifications.model'
import type { Tab, Toast } from '../app.model'

/**
 * Import boundary for `src/state/`:
 * Allowed: `react` (hooks only), `src/domain/*`, `src/knowledge/*`, `src/agents/*`, `src/notifications*`, `src/app.model.ts`, `src/state/*`.
 * Forbidden: `src/ui/*`, `src/shell/*` (UI depends on state, never the reverse).
 */

export type SheetId = 'handoff' | null

export type AppState = {
  readonly tab: Tab
  readonly deleting: boolean
  readonly toast: Toast | null
  readonly sheet: SheetId
  readonly sleepPrompt: SleepPhase | null
  readonly editing: BabyEvent[] | null
  readonly reminders: boolean
  readonly notifAccess: NotificationAccess
  readonly alertSettingsLoaded: boolean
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
  setNotifAccess(access: NotificationAccess): void
  markAlertSettingsLoaded(): void
}
