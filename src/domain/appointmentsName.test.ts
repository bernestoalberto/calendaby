import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { resolveChoices } from './choices'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'

const SEED_ID = 'appointmentsName-v1'
const NAV_LABEL_SQL = "SELECT label FROM ui_choice WHERE grp = 'bottomNav' AND value = 'calendar'"
const FEATURE_LABEL_SQL = "SELECT label FROM features WHERE id = 'calendar'"
const RENAME_NAV_TO_CUSTOM_SQL = "UPDATE ui_choice SET label = 'Doctor' WHERE grp = 'bottomNav' AND value = 'calendar'"
const allOn = () => true

async function labels(db: NodeSqlDriver) {
  const [nav] = await db.query<{ label: string }>(NAV_LABEL_SQL)
  const [feature] = await db.query<{ label: string }>(FEATURE_LABEL_SQL)
  return { nav: nav?.label, feature: feature?.label }
}

describe('appointmentsName-v1 seed', () => {
  it('a fresh install reads Visits for the nav tab and Appointments for the feature', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    expect(await labels(db)).toEqual({ nav: 'Visits', feature: 'Appointments' })
  })

  it('an upgraded install that still had Calendar reads Visits and Appointments', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db, undefined, undefined, SEEDS.filter((s) => s.id !== SEED_ID))
    expect(await labels(db)).toEqual({ nav: 'Calendar', feature: 'Calendar' })
    await SqliteEventStore.open(db)
    expect(await labels(db)).toEqual({ nav: 'Visits', feature: 'Appointments' })
  })

  it('keeps a label the parent changed', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db, undefined, undefined, SEEDS.filter((s) => s.id !== SEED_ID))
    await db.exec(RENAME_NAV_TO_CUSTOM_SQL)
    await SqliteEventStore.open(db)
    expect((await labels(db)).nav).toBe('Doctor')
  })

  it('the in-memory fallback for a corrupt bottomNav group reads Visits and keeps the id calendar', () => {
    const nav = resolveChoices('bottomNav', [], allOn)
    const tab = nav.find((c) => c.value === 'calendar')
    expect(tab?.label).toBe('Visits')
  })
})
