import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { backupFilename, parseBackupJson } from './backup'
import { SqliteEventStore } from './store'

describe('backup helpers', () => {
  it('builds a clean filename from the baby name and date', () => {
    const now = Date.parse('2026-12-07T15:00:00Z')
    expect(backupFilename('Baby', now)).toBe('calendaby-backup-2026-12-07.json')
    expect(backupFilename('Maya Rose!', now)).toBe('calendaby-maya-rose-2026-12-07.json')
  })

  it('rejects invalid JSON and invalid backup schemas', () => {
    expect(() => parseBackupJson('{not json')).toThrow('That file is not valid JSON.')
    expect(() => parseBackupJson(JSON.stringify({ version: 2 }))).toThrow('That file is not a valid Calendaby backup.')
  })
})

describe('SqliteEventStore backup round-trip', () => {
  it('exports user data without sync cursors and restores into a fresh store', async () => {
    const src = await SqliteEventStore.open(new NodeSqlDriver())
    await src.append({ kind: 'feed', at: 1_700_000_000_000, method: 'bottle', amountMl: 120 }, 'Mom')
    await src.setSetting('baby', 'Maya')
    await src.setSetting('syncHousehold', 'hh_secret')
    await src.setSetting('syncSeq', '42')
    await src.setSetting('syncBase.list.meds', '["Tylenol"]')
    await src.addActivityType('Music time')
    await src.addVaccineType('Yellow fever')
    await src.saveReminder({ slot: 0, text: 'Vitamin D', time: '09:00', repeat: { kind: 'daily' }, enabled: true })

    const exported = await src.exportBackup(1_700_000_100_000)
    expect(exported.version).toBe(1)
    expect(exported.events).toHaveLength(1)
    expect(exported.settings.baby).toBe('Maya')
    expect(exported.settings.syncHousehold).toBeUndefined()
    expect(exported.settings.syncSeq).toBeUndefined()
    expect(exported.settings['syncBase.list.meds']).toBeUndefined()

    const dest = await SqliteEventStore.open(new NodeSqlDriver())
    const first = await dest.importBackup(exported)
    expect(first.addedEvents).toBe(1)
    expect(first.skippedEvents).toBe(0)
    expect(dest.list()).toHaveLength(1)
    expect(dest.setting('baby')).toBe('Maya')
    expect(dest.setting('syncHousehold')).toBeUndefined()
    expect(await dest.pendingCount()).toBe(1)
    expect((await dest.listActivityTypes()).some((t) => t.label === 'Music time')).toBe(true)
    expect((await dest.listVaccineTypes()).some((t) => t.label === 'Yellow fever')).toBe(true)
    expect(await dest.listReminders()).toHaveLength(1)

    const second = await dest.importBackup(exported)
    expect(second.addedEvents).toBe(0)
    expect(second.skippedEvents).toBe(1)
    expect(dest.list()).toHaveLength(1)
  })
})
