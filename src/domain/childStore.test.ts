import { describe, expect, it } from 'vitest'
import type { SqlValue } from '../db/driver'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import {
  addStoredChild,
  applyRemoteChildren,
  confirmChildren,
  listStoredChildren,
  pendingChildChanges,
  removeStoredChild,
  updateStoredChild,
} from './childStore'
import { activeChildIdOrDefault, eventsForChild, resolveActiveChild } from './children'
import type { ChildProfile } from './children.model'
import type { ChildFieldRow } from './childSync.model'
import { SqliteEventStore } from './store'

const PRIMARY: ChildProfile = {
  id: 'default',
  name: 'Ana',
  birth: '',
  sex: '',
  dayStart: '07:00',
  nightStart: '19:00',
  wakeWindows: '',
  napLength: '',
  tummyGoal: '30',
  photo: '',
}
const SERVER_CHANGE_LIMIT = 100

/** Fails the first child_field write while `failOnce` is set, like an app killed midway through the upgrade. */
class FlakyDriver extends NodeSqlDriver {
  failOnce = false
  /** Counts down child_field writes; the write that reaches 0 fails once. */
  failAfter = -1
  override async exec(sql: string, params: SqlValue[] = []): Promise<void> {
    const insert = sql.includes('INSERT INTO child_field')
    if (insert && this.failAfter >= 0 && this.failAfter-- === 0) throw new Error('killed')
    if (this.failOnce && insert) {
      this.failOnce = false
      throw new Error('killed')
    }
    return super.exec(sql, params)
  }
}

async function seedLegacy(db: NodeSqlDriver, raw: string): Promise<void> {
  // Simulates a v33 phone: the settings table already holds the old JSON list.
  await db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
  await db.exec("INSERT INTO settings (key, value) VALUES ('children', ?)", [raw])
}

async function openWithLegacyChildren(raw: string | undefined): Promise<NodeSqlDriver> {
  const db = new NodeSqlDriver()
  if (raw !== undefined) await seedLegacy(db, raw)
  await SqliteEventStore.open(db)
  return db
}

/** What a server that stores everything it is sent answers. */
const storedAll = (sent: readonly { childId: string; field: ChildFieldRow['field']; value: string }[]): ChildFieldRow[] =>
  sent.map(({ childId, field, value }) => ({ childId, field, value }))

describe('childStore (schema v34)', () => {
  it('upgrades extra babies from the children JSON, skipping default, invalid babies and bad values', async () => {
    const raw = JSON.stringify([
      { id: 'default', name: 'Ana' },
      { id: 'leo', name: 'Leo', birth: '2026-01-02', sex: 'boy', dayStart: 'not a time' },
      { id: 'nameless', name: '' },
      { nope: true },
    ])
    const db = await openWithLegacyChildren(raw)
    const list = await listStoredChildren(db, PRIMARY)
    expect(list.map((c) => c.id)).toEqual(['default', 'leo'])
    expect(list[1]).toMatchObject({ name: 'Leo', birth: '2026-01-02', sex: 'boy', dayStart: '07:00' })
    const pending = await pendingChildChanges(db)
    expect(pending.every((c) => c.childId === 'leo' && c.onlyIfMissing === true)).toBe(true)
    expect(pending.some((c) => c.field === 'dayStart')).toBe(false)
    const [{ value }] = await db.query<{ value: string }>("SELECT value FROM settings WHERE key = 'children'")
    expect(value).toBe(raw)
  })

  it('survives a broken children JSON and caps the upgrade at MAX_CHILDREN', async () => {
    expect(await listStoredChildren(await openWithLegacyChildren('{broken'), PRIMARY)).toHaveLength(1)
    const many = Array.from({ length: 15 }, (_, i) => ({ id: `kid-${i}`, name: `Kid ${i}` }))
    const db = await openWithLegacyChildren(JSON.stringify(many))
    expect(await listStoredChildren(db, PRIMARY)).toHaveLength(10)
  })

  it('redoes the upgrade when the app was killed midway, before v34 was saved', async () => {
    const db = new FlakyDriver()
    await seedLegacy(db, JSON.stringify([{ id: 'leo', name: 'Leo' }]))
    db.failOnce = true
    await expect(SqliteEventStore.open(db)).rejects.toThrow('killed')
    await SqliteEventStore.open(db)
    const [{ user_version }] = await db.query<{ user_version: number }>('PRAGMA user_version')
    expect(user_version).toBe(34)
    expect((await listStoredChildren(db, PRIMARY)).map((c) => c.id)).toEqual(['default', 'leo'])
  })

  it.each([1, 2])('keeps every field of a baby whose upgrade was killed after %i field writes', async (written) => {
    const db = new FlakyDriver()
    await seedLegacy(db, JSON.stringify([{ id: 'leo', name: 'Leo', birth: '2026-01-02', sex: 'boy' }, { id: 'leo', name: 'Dup' }]))
    db.failAfter = written
    await expect(SqliteEventStore.open(db)).rejects.toThrow('killed')
    await SqliteEventStore.open(db)
    const list = await listStoredChildren(db, PRIMARY)
    expect(list.map((c) => c.id)).toEqual(['default', 'leo'])
    expect(list[1]).toMatchObject({ name: 'Leo', birth: '2026-01-02', sex: 'boy' })
  })

  it('adds babies with random ids, validates updates, hides, and keeps the first baby out of the table', async () => {
    const db = await openWithLegacyChildren(undefined)
    const a = await addStoredChild(db, { name: 'Leo' })
    const b = await addStoredChild(db, { name: 'Leo' })
    expect(a.id).not.toBe('leo')
    expect(a.id).not.toBe(b.id)
    await updateStoredChild(db, a.id, { birth: '2026-03-04' })
    await expect(updateStoredChild(db, a.id, { name: '  ' })).rejects.toThrow()
    await expect(updateStoredChild(db, a.id, { sex: 'robot' })).rejects.toThrow()
    await removeStoredChild(db, b.id)
    const list = await listStoredChildren(db, PRIMARY)
    expect(list.map((c) => c.id)).toEqual(['default', a.id])
    expect(list[1]).toMatchObject({ name: 'Leo', birth: '2026-03-04' })
    const pending = await pendingChildChanges(db)
    expect(pending.some((c) => c.childId === b.id && c.field === 'state' && c.value === 'hidden')).toBe(true)
    expect(pending.some((c) => c.childId === 'default')).toBe(false)
    await expect(addStoredChild(db, { name: '  ' })).rejects.toThrow()
  })

  it('confirms only what the server stored; a refused baby stays dirty and re-sends its name', async () => {
    const db = await openWithLegacyChildren(undefined)
    const a = await addStoredChild(db, { name: 'Leo' })
    const b = await addStoredChild(db, { name: 'Mia' })
    const sent = await pendingChildChanges(db)
    await confirmChildren(db, sent, storedAll(sent.filter((c) => c.childId === a.id)))
    await updateStoredChild(db, b.id, { birth: '2026-02-02' })
    const again = await pendingChildChanges(db)
    expect(again.every((c) => c.childId === b.id)).toBe(true)
    expect(again.some((c) => c.field === 'name' && c.value === 'Mia')).toBe(true)
    await confirmChildren(db, again, storedAll(again))
    await updateStoredChild(db, b.id, { birth: '2026-02-03' })
    expect((await pendingChildChanges(db)).map((c) => c.field)).toEqual(['birth'])
  })

  it('splits more than 100 dirty rows into batches of whole babies', async () => {
    const db = await openWithLegacyChildren(undefined)
    // Rows written straight in: 12 babies x 9 fields = 108 dirty rows, more than one request carries.
    const fields = { birth: '2026-01-01', sex: 'girl', dayStart: '06:00', nightStart: '20:00', wakeWindows: '', tummyGoal: '20' }
    for (let i = 0; i < 12; i++) {
      await db.exec("INSERT INTO child_field (child_id, field, value, dirty, fill, origin) VALUES (?, 'name', ?, 1, 0, 'local')", [`k${i}`, `K${i}`])
      await db.exec("INSERT INTO child_field (child_id, field, value, dirty, fill, origin) VALUES (?, 'state', 'hidden', 1, 0, 'local')", [`k${i}`])
      for (const [field, value] of Object.entries(fields)) {
        await db.exec("INSERT INTO child_field (child_id, field, value, dirty, fill, origin) VALUES (?, ?, ?, 1, 0, 'local')", [`k${i}`, field, value || '1'])
      }
    }
    const batch = await pendingChildChanges(db)
    expect(batch.length).toBeLessThanOrEqual(SERVER_CHANGE_LIMIT)
    expect(batch.length).toBeGreaterThan(0)
    const babies = new Set(batch.map((c) => c.childId))
    for (const id of babies) expect(batch.some((c) => c.childId === id && c.field === 'name')).toBe(true)
  })

  it('keeps dirty fields over remote rows and ignores nameless remote babies', async () => {
    const db = await openWithLegacyChildren(undefined)
    const a = await addStoredChild(db, { name: 'Leo' })
    const sent = await pendingChildChanges(db)
    await confirmChildren(db, sent, storedAll(sent))
    await updateStoredChild(db, a.id, { birth: '2026-05-05' })
    await applyRemoteChildren(db, [
      { childId: a.id, field: 'birth', value: '2026-01-01' },
      { childId: a.id, field: 'name', value: 'Leon' },
      { childId: 'ghost', field: 'birth', value: '2026-01-01' },
      { childId: 'mia', field: 'name', value: 'Mia' },
    ])
    const list = await listStoredChildren(db, PRIMARY)
    expect(list.map((c) => c.id)).toEqual(['default', a.id, 'mia'])
    expect(list[1]).toMatchObject({ name: 'Leon', birth: '2026-05-05' })
    expect(await pendingChildChanges(db)).toHaveLength(1)
  })

  it('resetSync drops babies received from the old household and offers local ones onlyIfMissing', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const mine = await addStoredChild(db, { name: 'Leo' })
    await confirmChildren(db, await pendingChildChanges(db), storedAll(await pendingChildChanges(db)))
    await applyRemoteChildren(db, [{ childId: 'theirs', field: 'name', value: 'Mia' }])
    await store.resetSync('new-household')
    expect((await listStoredChildren(db, PRIMARY)).map((c) => c.id)).toEqual(['default', mine.id])
    const pending = await pendingChildChanges(db)
    expect(pending.length).toBeGreaterThan(0)
    expect(pending.every((c) => c.childId === mine.id && c.onlyIfMissing)).toBe(true)
  })

  it('a restored backup imports its children setting without overwriting newer rows, and wipe drops the table', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await applyRemoteChildren(db, [{ childId: 'leo', field: 'name', value: 'Leo newer' }])
    await store.importBackup({
      ...(await store.exportBackup()),
      settings: { children: JSON.stringify([{ id: 'leo', name: 'Leo old' }, { id: 'mia', name: 'Mia' }]) },
    })
    const list = await listStoredChildren(db, PRIMARY)
    expect(list.map((c) => [c.id, c.name])).toEqual([
      ['default', 'Ana'],
      ['leo', 'Leo newer'],
      ['mia', 'Mia'],
    ])
    await store.wipe()
    const tables = await db.query<{ name: string }>("SELECT name FROM sqlite_master WHERE name = 'child_field'")
    expect(tables).toEqual([])
  })
})

describe('app wiring for the shared baby store', () => {
  it('store wrappers add, edit, remove and list babies through the table, not the children setting', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const leo = await store.addChild({ name: 'Leo' })
    await store.updateChild(leo.id, { birth: '2026-01-02' })
    expect((await store.listChildren(PRIMARY)).map((c) => [c.id, c.birth])).toEqual([
      ['default', PRIMARY.birth],
      [leo.id, '2026-01-02'],
    ])
    expect(store.setting('children')).toBeUndefined()
    await store.removeChild(leo.id)
    expect((await store.listChildren(PRIMARY)).map((c) => c.id)).toEqual(['default'])
  })

  it('a backup round trip restores babies added through the table without replacing newer rows', async () => {
    const src = await SqliteEventStore.open(new NodeSqlDriver())
    const leo = await src.addChild({ name: 'Leo', sex: 'boy' })
    const payload = await src.exportBackup()
    expect(JSON.parse(payload.settings.children ?? '[]')).toEqual([expect.objectContaining({ id: leo.id, name: 'Leo' })])
    const destDb = new NodeSqlDriver()
    const dest = await SqliteEventStore.open(destDb)
    await applyRemoteChildren(destDb, [{ childId: leo.id, field: 'name', value: 'Leo newer' }])
    await dest.importBackup(JSON.parse(JSON.stringify(payload)))
    expect((await dest.listChildren(PRIMARY)).map((c) => [c.id, c.name, c.sex])).toEqual([
      ['default', PRIMARY.name, PRIMARY.sex],
      [leo.id, 'Leo newer', 'boy'],
    ])
  })

  it('falls back to the first baby when the active id is no longer listed', () => {
    const list: ChildProfile[] = [{ ...PRIMARY, id: 'default' }, { ...PRIMARY, id: 'leo', name: 'Leo' }]
    expect(activeChildIdOrDefault(list, 'leo')).toBe('leo')
    expect(activeChildIdOrDefault(list, 'gone')).toBe('default')
  })

  it('keeps the chosen baby id while the list is still loading, so a log is not filed under the first baby', () => {
    const list: ChildProfile[] = [{ ...PRIMARY, id: 'default' }]
    expect(resolveActiveChild(list, 'leo', false).id).toBe('leo')
    expect(resolveActiveChild(list, 'leo', true).id).toBe('default')
  })

  it('entries for a baby with no profile yet are not shown as the first baby', () => {
    const events = [
      { id: 'a', childId: 'unknown' },
      { id: 'b' },
    ] as unknown as Parameters<typeof eventsForChild>[0]
    expect(eventsForChild(events, 'default').map((e) => e.id)).toEqual(['b'])
  })
})
