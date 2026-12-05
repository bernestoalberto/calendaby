import type { Reminder, SaveCheck } from '../domain/reminders.model'
import type { AppStateStore } from './appState.model'

/** What the reminder form hands over: an existing reminder keeps its slot, a new one leaves it out. */
export type ReminderDraft = Omit<Reminder, 'slot'> & { readonly slot?: number }

/** The outcome of a save: the stored reminder, or why nothing changed. */
export type ReminderSaveResult = { ok: true; reminder: Reminder } | { ok: false; reason: string }

/** Where reminders are written; `SqliteEventStore` fits. */
export interface ReminderWriter {
  saveReminder(reminder: Reminder): Promise<void>
  deleteReminder(slot: number): Promise<void>
  /** Every slot with a stored row, readable or not. */
  occupiedReminderSlots(): Promise<number[]>
}

/** What the reminder actions need; injected so tests run without SQLite or Capacitor. */
export interface ReminderActionsDeps {
  readonly state: Pick<AppStateStore, 'getSnapshot' | 'setReminderList' | 'setToast'>
  readonly store: ReminderWriter
  /** Cancels notification ids at once; queued before the state update so the re-sync runs after it. */
  readonly cancelReminderIds: (ids: readonly number[]) => Promise<void>
  readonly now: () => number
}

/** The functions the reminder UI calls. Neither throws; every failure comes back as a reason. */
export interface ReminderActions {
  save(draft: ReminderDraft): Promise<ReminderSaveResult>
  /** On failure nothing changed and `reason` says why. */
  remove(slot: number): Promise<SaveCheck>
}
