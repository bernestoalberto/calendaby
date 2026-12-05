/**
 * How a reminder repeats. A one-off carries its local date as YYYY-MM-DD. Weekdays are numbered like
 * java.util.Calendar.DAY_OF_WEEK: 1 = Sunday .. 7 = Saturday.
 */
type ReminderRepeat =
  | { kind: 'once'; date: string }
  | { kind: 'daily' }
  | { kind: 'weekdays'; days: number[] }

/** A parent's own reminder, stored in one of a fixed number of slots. `time` is local HH:MM. */
export interface Reminder {
  slot: number
  text: string
  time: string
  repeat: ReminderRepeat
  enabled: boolean
}

/** A `reminder` table row as SQLite returns it; `body` is the reminder as JSON. */
export type ReminderDbRow = {
  slot: number
  body: string
}

/** Where reminders are written; `SqliteEventStore` implements it. */
export interface ReminderWriter {
  saveReminder(reminder: Reminder): Promise<void>
  deleteReminder(slot: number): Promise<void>
  /** Every slot with a stored row, readable or not. */
  occupiedReminderSlots(): Promise<number[]>
}

/** Why a reminder cannot be saved, or that it can. */
export type SaveCheck = { ok: true } | { ok: false; reason: string }
