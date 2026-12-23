import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'

const GEMINI_SEED_ID = 'features-gemini-v1'
const geminiRows = async (store: SqliteEventStore) => (await store.listFeatures()).filter((f) => f.id === 'gemini')

describe('the Gemini switch', () => {
  it('reaches a phone that already had the older seeds, last in the list and on', async () => {
    const db = new NodeSqlDriver()
    const before = await SqliteEventStore.open(db, undefined, undefined, SEEDS.filter((s) => s.id !== GEMINI_SEED_ID))
    expect(await geminiRows(before)).toHaveLength(0)
    const after = await SqliteEventStore.open(db)
    expect(await geminiRows(after)).toEqual([expect.objectContaining({ label: 'Gemini', group: 'Profile', enabled: true })])
    expect((await after.listFeatures()).at(-1)?.id).toBe('gemini')
  })

  it('keeps a stored off choice, even if the seed runs again', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    await store.setFeature('gemini', false)
    for (const sql of SEEDS.find((s) => s.id === GEMINI_SEED_ID)?.statements ?? []) db.db.exec(sql)
    const rows = await geminiRows(await SqliteEventStore.open(db))
    expect(rows).toHaveLength(1)
    expect(rows[0].enabled).toBe(false)
  })

  it('is announced on the Profile tab and says sign-in is needed', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const item = store.whatsNew().find((i) => i.id === 'gemini-guide')
    expect(item).toMatchObject({ tab: 'profile', target: 'gemini', where: 'Profile > Gemini', seen: false })
    expect(item?.body).toMatch(/sign in.*turn on Gemini in Profile > Features/i)
  })
})
