import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'
import { shouldWelcomeWithTour } from './whatsNewStore'

describe('whatsNew store', () => {
  it('seeds initial feature highlights on open and marks individual or all items seen', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)
    const items = store.whatsNew()
    expect(items.length).toBeGreaterThanOrEqual(3)
    expect(items.every((i) => !i.seen)).toBe(true)
    expect(items[0].target).toBe('date-pill')
    expect(items[0].where).toContain('Timeline')

    await store.markWhatsNewSeen([items[0].id])
    expect(store.whatsNew().find((i) => i.id === items[0].id)?.seen).toBe(true)
    expect(store.whatsNew().filter((i) => !i.seen)).toHaveLength(items.length - 1)

    // Persists across reopen.
    const reopened = await SqliteEventStore.open(db)
    expect(reopened.whatsNew().find((i) => i.id === items[0].id)?.seen).toBe(true)

    await reopened.markWhatsNewSeen()
    expect(reopened.whatsNew().every((i) => i.seen)).toBe(true)
  })

  it('adds newly rolled-out highlights via a new seed without resetting seen ones', async () => {
    const db = new NodeSqlDriver()
    const first = await SqliteEventStore.open(db)
    await first.markWhatsNewSeen()

    const extra = {
      id: 'whatsNew-test-v99',
      since: Infinity,
      statements: [
        `INSERT OR IGNORE INTO whats_new (id, title, body, tab, target, where_path, sort) VALUES ('new-feature', 'New feature', 'Try it out.', 'today', 'say-it', 'Today > Say it', 40)`,
      ],
    }
    const upgraded = await SqliteEventStore.open(db, undefined, undefined, [...SEEDS, extra])
    const unseen = upgraded.whatsNew().filter((i) => !i.seen)
    expect(unseen.map((i) => i.id)).toEqual(['new-feature'])
  })

  it('seeds the visit-notes highlight on the calendar tab so the tour can reach it', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const item = store.whatsNew().find((i) => i.id === 'visit-notes')
    expect(item).toMatchObject({ tab: 'calendar', target: 'visit-notes', seen: false })
  })

  it('seeds the health-filter highlight on the calendar tab so the tour can reach it', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const item = store.whatsNew().find((i) => i.id === 'health-filter')
    expect(item).toMatchObject({ tab: 'calendar', target: 'health-filter', seen: false })
  })

  it('seeds the wider-health-search highlight on the Visits title, which is there signed in and out', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const item = store.whatsNew().find((i) => i.id === 'wider-health-search')
    expect(item).toMatchObject({ tab: 'calendar', target: 'health-filter', seen: false })
  })

  it('seeds the temperature-colors highlight on the activity tab', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const item = store.whatsNew().find((i) => i.id === 'temperature-colors')
    expect(item).toMatchObject({ tab: 'activity', where: 'Activity > Temperature', seen: false })
    expect(item?.target).toBeFalsy()
  })

  it('seeds the shared-babies highlight on the profile tab without a tour target', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const item = store.whatsNew().find((i) => i.id === 'shared-babies')
    expect(item).toMatchObject({ tab: 'profile', where: 'Profile > Baby', seen: false })
    expect(item?.target).toBeFalsy()
  })

  it('welcomes new users with the app tour once when no events exist', () => {
    expect(shouldWelcomeWithTour({ eventCount: 0, tourDone: undefined, unseenCount: 3, hasJoinCode: false })).toBe(true)
    expect(shouldWelcomeWithTour({ eventCount: 2, tourDone: undefined, unseenCount: 3, hasJoinCode: false })).toBe(false)
    expect(shouldWelcomeWithTour({ eventCount: 0, tourDone: 'yes', unseenCount: 3, hasJoinCode: false })).toBe(false)
    expect(shouldWelcomeWithTour({ eventCount: 0, tourDone: undefined, unseenCount: 0, hasJoinCode: false })).toBe(false)
    expect(shouldWelcomeWithTour({ eventCount: 0, tourDone: undefined, unseenCount: 3, hasJoinCode: true })).toBe(false)
  })
})
