import type { SqlDriver } from '../db/driver'
import type { Reminder, ReminderDbRow } from './reminders.model'
import { reminderSchema } from './reminders'

/** One row per slot; the reminder is kept as JSON and validated again on read. Per phone, never synced. */
export const CREATE_REMINDER_SQL = `CREATE TABLE IF NOT EXISTS reminder (
  slot INTEGER PRIMARY KEY,
  body TEXT NOT NULL
)`
const LIST_REMINDERS_SQL = 'SELECT slot, body FROM reminder ORDER BY slot'
const SAVE_REMINDER_SQL = 'INSERT INTO reminder (slot, body) VALUES (?, ?) ON CONFLICT(slot) DO UPDATE SET body = excluded.body'
const DELETE_REMINDER_SQL = 'DELETE FROM reminder WHERE slot = ?'
const LIST_REMINDER_SLOTS_SQL = 'SELECT slot FROM reminder ORDER BY slot'
const UNREADABLE_ROW_LOG = 'Skipped unreadable reminder in slot'
const SLOT_MISMATCH = 'slot does not match its row'

/** Logs the slot and the error only: the body is the parent's text and is never logged. */
function skipRow(slot: number, error: unknown): undefined {
  console.warn(`${UNREADABLE_ROW_LOG} ${slot}`, error)
  return undefined
}

/** A stored reminder, or undefined (logged) when the row is not JSON or not a valid reminder for its slot. */
function parseReminderRow(row: ReminderDbRow): Reminder | undefined {
  try {
    const parsed = reminderSchema.safeParse(JSON.parse(row.body))
    if (!parsed.success) return skipRow(row.slot, parsed.error.issues.map((i) => i.path.join('.')))
    return parsed.data.slot === row.slot ? parsed.data : skipRow(row.slot, SLOT_MISMATCH)
  } catch (err: unknown) {
    return skipRow(row.slot, err instanceof Error ? err.name : err)
  }
}

/** Every slot holding a row, readable or not, so a new reminder never overwrites an unreadable one. */
export async function occupiedReminderSlots(db: SqlDriver): Promise<number[]> {
  const rows = await db.query<Pick<ReminderDbRow, 'slot'>>(LIST_REMINDER_SLOTS_SQL)
  return rows.map((row) => row.slot)
}

/** Every readable reminder in slot order. A corrupt row is logged, skipped and left in place. */
export async function listReminders(db: SqlDriver): Promise<Reminder[]> {
  const rows = await db.query<ReminderDbRow>(LIST_REMINDERS_SQL)
  return rows.flatMap((row) => parseReminderRow(row) ?? [])
}

/** Stores the reminder in its slot, replacing whatever was there. */
export async function saveReminder(db: SqlDriver, reminder: Reminder): Promise<void> {
  await db.exec(SAVE_REMINDER_SQL, [reminder.slot, JSON.stringify(reminder)])
}

export async function deleteReminder(db: SqlDriver, slot: number): Promise<void> {
  await db.exec(DELETE_REMINDER_SQL, [slot])
}
