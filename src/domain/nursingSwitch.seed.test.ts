import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'

const SEED_ID = 'nursing-switch-v1'
const tabs = (store: SqliteEventStore, on: readonly string[]) => store.choices('logTab', (id) => on.includes(id)).map((c) => c.value)

describe('the Nursing switch', () => {
  it('is on for a fresh install and for a phone upgraded from the build before it, keeping their other switches', async () => {
    const db = new NodeSqlDriver()
    const before = await SqliteEventStore.open(db, undefined, undefined, SEEDS.filter((s) => s.id !== SEED_ID))
    await before.setFeature('pumping', false)
    const after = await SqliteEventStore.open(db)
    const features = await after.listFeatures()
    expect(features.find((f) => f.id === 'nursing')).toMatchObject({ label: 'Nursing', group: 'Log', enabled: true })
    expect(features.find((f) => f.id === 'pumping')).toMatchObject({ enabled: false })
  })

  it('leaves the Breastfeeding tab while either nursing or pumping is on', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect(tabs(store, ['nursing'])).toContain('breast')
    expect(tabs(store, ['pumping'])).toContain('breast')
    expect(tabs(store, [])).not.toContain('breast')
  })

  it('tells people about it', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    expect(store.whatsNew().map((i) => i.id)).toContain('nursing-switch')
  })
})
