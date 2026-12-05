import { describe, expect, it, vi } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { parseLogGap } from '../domain/logReminder'
import type { Reminder } from '../domain/reminders.model'
import { REMINDER_ID_BASE, REMINDER_ID_MAX } from '../domain/reminders'
import { parseSchedule } from '../domain/schedule'
import { SqliteEventStore } from '../domain/store'
import type { AlertSyncInput } from './alerts.model'
import { alertSyncPlan, syncScheduledAlerts } from './alerts'

const NOON = new Date(2026, 11, 3, 12, 0).getTime()
const VITAMIN_SLOT = 2

const vitamin: Reminder = { slot: VITAMIN_SLOT, text: 'Vitamin D', time: '13:00', repeat: { kind: 'daily' }, enabled: true }

const input = (patch: Partial<AlertSyncInput> = {}): AlertSyncInput => ({
  loaded: true,
  reminders: true,
  notifAccess: 'granted',
  baby: 'Maya',
  events: [],
  appointments: [],
  reminderList: [vitamin],
  at: NOON,
  schedule: parseSchedule({}),
  on: () => false,
  briefingTime: '18:00',
  tonight: undefined,
  logGapSetting: parseLogGap('off'),
  ...patch,
})

const isReminder = (id: number) => id >= REMINDER_ID_BASE && id <= REMINDER_ID_MAX

describe('alertSyncPlan', () => {
  it('plans nothing before the alert settings load, so a cold start keeps pending alerts', () => {
    expect(alertSyncPlan(input({ loaded: false, reminders: false, notifAccess: 'prompt', reminderList: [] }))).toBeUndefined()
  })

  it('schedules saved reminders once the settings have loaded', () => {
    const plan = alertSyncPlan(input())
    expect(plan?.active).toBe(true)
    expect(plan?.alerts.filter((a) => isReminder(a.id)).map((a) => a.body)).toEqual(['Vitamin D'])
  })

  it('schedules no reminder when the reminders switch is off or permission is missing', () => {
    expect(alertSyncPlan(input({ reminders: false }))).toEqual({ active: false, alerts: [], keep: [] })
    expect(alertSyncPlan(input({ notifAccess: 'denied' }))).toEqual({ active: false, alerts: [], keep: [] })
  })
})

describe('syncScheduledAlerts', () => {
  it('does not touch the phone alerts before the settings load', () => {
    const sync = vi.fn(() => Promise.resolve())
    syncScheduledAlerts(input({ loaded: false }), sync, vi.fn())
    expect(sync).not.toHaveBeenCalled()
  })

  it('syncs the reminders after load and warns when the sync fails', async () => {
    const warn = vi.fn()
    const sync = vi.fn(() => Promise.reject(new Error('plugin down')))
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    syncScheduledAlerts(input(), sync, warn)
    expect(sync).toHaveBeenCalledWith(true, expect.arrayContaining([expect.objectContaining({ body: 'Vitamin D' })]), expect.any(Array))
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce())
  })
})

describe('SqliteEventStore reminders', () => {
  it('saves, lists and deletes reminders through the store', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.saveReminder(vitamin)
    expect(await store.listReminders()).toEqual([vitamin])
    await store.deleteReminder(VITAMIN_SLOT)
    expect(await store.listReminders()).toEqual([])
  })
})
