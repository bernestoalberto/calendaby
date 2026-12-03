import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SqliteEventStore } from './store'

const CHOICES_OFFERED_KEY = 'sharedChoicesOffered'

/** An upgraded phone: real choices made before sharing knew these keys, and no offer marker yet. */
async function upgradedPhone(sql: string): Promise<SqliteEventStore> {
  const driver = new NodeSqlDriver()
  await SqliteEventStore.open(driver)
  driver.db.exec(`DELETE FROM shared_setting; DELETE FROM settings WHERE key = '${CHOICES_OFFERED_KEY}'; ${sql}`)
  return SqliteEventStore.open(driver)
}

describe('offering existing choices once', () => {
  it('offers nothing on a fresh database', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect((await store.pendingSettings()).changes).toEqual([])
  })

  it('offers nothing when every choice is still the default', async () => {
    const store = await upgradedPhone('SELECT 1')
    expect((await store.pendingSettings()).changes).toEqual([])
  })

  it('offers a changed unit, sleep goal and list as fill-only', async () => {
    const store = await upgradedPhone(`UPDATE settings SET value = 'ml' WHERE key = 'unit';
      UPDATE settings SET value = '12' WHERE key = 'sleepGoalHours';
      DELETE FROM option_list WHERE list = 'meds' AND value = 'Tylenol'`)
    const { changes } = await store.pendingSettings()
    expect(changes.map((c) => c.key)).toEqual(['list.meds', 'sleepGoalAuto', 'sleepGoalHours', 'unit'])
    expect(changes.every((c) => c.onlyIfMissing)).toBe(true)
    expect(changes.find((c) => c.key === 'list.meds')).toMatchObject({ base: '[]' })
  })

  it('offers sleepGoalAuto alone when only it was switched', async () => {
    const store = await upgradedPhone(`UPDATE settings SET value = 'off' WHERE key = 'sleepGoalAuto'`)
    expect((await store.pendingSettings()).changes.map((c) => c.key)).toEqual(['sleepGoalAuto'])
  })

  it('offers only once', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec(`DELETE FROM settings WHERE key = '${CHOICES_OFFERED_KEY}'; UPDATE settings SET value = 'ml' WHERE key = 'unit'`)
    const first = await SqliteEventStore.open(driver)
    await first.markSettingsSynced((await first.pendingSettings()).sent)
    const again = await SqliteEventStore.open(driver)
    expect((await again.pendingSettings()).changes).toEqual([])
  })
})
