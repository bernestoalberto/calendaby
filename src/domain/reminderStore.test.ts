import { describe, expect, it, vi } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import type { Reminder } from './reminders.model'
import { deleteReminder, listReminders, occupiedReminderSlots, saveReminder } from './reminderStore'
import { SqliteEventStore } from './store'

const PREVIOUS_VERSION = 19
const REMINDER_VERSION = 20
const CURRENT_VERSION = 32
const SLOT_A = 0
const SLOT_B = 3
const CORRUPT_SLOT = 7
const PAST_DATE = '2020-01-01'

const daily = (slot: number, text = 'Vitamin D'): Reminder => ({ slot, text, time: '08:30', repeat: { kind: 'daily' }, enabled: true })
const pastOnce: Reminder = { slot: SLOT_B, text: 'Call the clinic', time: '09:00', repeat: { kind: 'once', date: PAST_DATE }, enabled: true }

const userVersion = async (db: NodeSqlDriver): Promise<number> => {
  const [{ user_version }] = await db.query<{ user_version: number }>('PRAGMA user_version')
  return user_version
}

describe('reminder storage', () => {
  it('upgrades a v19 phone to v20 with an empty reminder table', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec('DROP TABLE reminder')
    await db.exec(`PRAGMA user_version = ${PREVIOUS_VERSION}`)

    await SqliteEventStore.open(db)
    expect(await userVersion(db)).toBe(CURRENT_VERSION)
    expect(await listReminders(db)).toEqual([])
  })

  it('upgrades a v20 phone to v21 with the seeded ui_choice table', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec('DROP TABLE ui_choice')
    await db.exec("DELETE FROM seed_applied WHERE id = 'uiChoices-v1'")
    await db.exec(`PRAGMA user_version = ${REMINDER_VERSION}`)

    await SqliteEventStore.open(db)
    expect(await userVersion(db)).toBe(CURRENT_VERSION)
    const [{ n }] = await db.query<{ n: number }>('SELECT COUNT(*) AS n FROM ui_choice')
    expect(n).toBeGreaterThan(0)
  })

  it('saves by slot, replaces the same slot, lists in slot order and deletes', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await saveReminder(db, daily(SLOT_B))
    await saveReminder(db, daily(SLOT_A))
    await saveReminder(db, daily(SLOT_A, 'Pump'))

    expect(await listReminders(db)).toEqual([daily(SLOT_A, 'Pump'), daily(SLOT_B)])
    await deleteReminder(db, SLOT_A)
    expect(await listReminders(db)).toEqual([daily(SLOT_B)])
  })

  it('loads a past one-off so it can show as done', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await saveReminder(db, pastOnce)
    expect(await listReminders(db)).toEqual([pastOnce])
  })

  it('skips corrupt rows without throwing or deleting them', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await saveReminder(db, daily(SLOT_A))
    await db.exec('INSERT INTO reminder (slot, body) VALUES (?, ?)', [CORRUPT_SLOT, '{not json'])
    await db.exec('INSERT INTO reminder (slot, body) VALUES (?, ?)', [CORRUPT_SLOT + 1, JSON.stringify({ text: 'no time' })])

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(await listReminders(db)).toEqual([daily(SLOT_A)])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(String(CORRUPT_SLOT)), expect.anything())
    expect(JSON.stringify(warn.mock.calls)).not.toContain('no time')
    expect(await occupiedReminderSlots(db)).toEqual([SLOT_A, CORRUPT_SLOT, CORRUPT_SLOT + 1])
    warn.mockRestore()
    const [{ n }] = await db.query<{ n: number }>('SELECT COUNT(*) AS n FROM reminder')
    expect(n).toBe(3)
  })

  it('wipe() removes stored reminders', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await saveReminder(db, daily(SLOT_A))
    await store.wipe()

    await SqliteEventStore.open(db)
    expect(await listReminders(db)).toEqual([])
  })
})
