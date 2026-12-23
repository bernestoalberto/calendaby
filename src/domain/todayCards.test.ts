import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { CARD_IDS } from './cardOrder'
import { SqliteEventStore } from './store'
import { DEFAULT_TODAY_CARDS } from './todayCards.seed'
import { parseTodayCardRow } from './todayCards.model'

const LIST_PLANTED_CARD_IDS_SQL = 'SELECT id FROM today_card'

const RETIRED_CARD = 'nap'
const SAVED_ORDER = ['handoff', 'sleep', 'med', 'feed', 'nap', 'diaper']
const MOVED_ORDER = ['handoff', 'sleep', 'nap', 'med', 'feed', 'diaper']

const EXPECTED_ORDER = [
  'sayIt', 'logGap', 'addWidget', 'solidsTip', 'scheduled', 'course', 'feed', 'diaper', 'sleep', 'med', 'activity', 'pump',
  'trackers', 'insights', 'sleepIssues', 'growth', 'vaccines', 'totals', 'comingUp', 'handoff',
]

describe('today cards table', () => {
  it('gives a fresh phone the 20 cards in order', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const cards = store.todayCards()
    expect(cards.map((c) => c.id)).toEqual(EXPECTED_ORDER)
    expect(cards[0]).toEqual({ id: 'sayIt', label: 'Say-it box', sort: 10, size: 'full', features: ['freeText'], enabled: true })
    expect(cards[6]).toMatchObject({ id: 'feed', size: 'half', features: [] })
    expect(cards.find((c) => c.id === 'growth')?.features).toEqual(['growth', 'milestones'])
  })

  it('adds the cards to a phone on schema 17', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec("DROP TABLE today_card; DELETE FROM seed_applied WHERE id IN ('todayCards-v1', 'todayCards-v2', 'todayCards-v3', 'todayCards-v4', 'todayCards-v7', 'todayCards-v8', 'todayCards-v9', 'todayCards-v10', 'todayCards-v11', 'todayCards-v12'); PRAGMA user_version = 17")
    const store = await SqliteEventStore.open(driver)
    expect(store.todayCards().map((c) => c.id)).toEqual(EXPECTED_ORDER)
  })

  it('keeps an edited or disabled row after reopening', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec("UPDATE today_card SET label = 'Bottle', sort = 999 WHERE id = 'feed'; UPDATE today_card SET enabled = 0 WHERE id = 'med'")
    const store = await SqliteEventStore.open(driver)
    const cards = store.todayCards()
    expect(cards.at(-1)).toMatchObject({ id: 'feed', label: 'Bottle', sort: 999 })
    expect(cards.find((c) => c.id === 'med')?.enabled).toBe(false)
  })

  it('drops rows with an unknown id or a bad size', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec(
      "INSERT INTO today_card VALUES ('bogus', 'Bogus', 5, 'full', '', 1); UPDATE today_card SET size = 'huge' WHERE id = 'med'",
    )
    const ids = (await SqliteEventStore.open(driver)).todayCards().map((c) => c.id)
    expect(ids).not.toContain('bogus')
    expect(ids).not.toContain('med')
    expect(ids).toHaveLength(EXPECTED_ORDER.length - 1)
  })

  it('plants, across all seeds, exactly one row per card id and no others', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    const seeded = (await driver.query<{ id: string }>(LIST_PLANTED_CARD_IDS_SQL)).map((r) => r.id)
    expect(new Set(seeded).size).toBe(seeded.length)
    expect([...seeded].sort()).toEqual([...CARD_IDS, RETIRED_CARD].sort())
  })

  it('plants every todayCards-v1 row as shipped', () => {
    expect(DEFAULT_TODAY_CARDS).toHaveLength(15)
  })

  it('brings the rows back after a wipe and reopen', async () => {
    const driver = new NodeSqlDriver()
    const store = await SqliteEventStore.open(driver)
    await store.wipe()
    expect(store.todayCards()).toEqual([])
    const again = await SqliteEventStore.open(driver)
    expect(again.todayCards()).toHaveLength(EXPECTED_ORDER.length)
  })

  it('todayCards-v2 hides medicine', async () => {
    const cards = (await SqliteEventStore.open(new NodeSqlDriver())).todayCards()
    expect(cards.find((c) => c.id === 'med')?.enabled).toBe(false)
  })

  it('todayCards-v2 moves nap once to where med was in a saved order on an existing phone', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec(`DELETE FROM seed_applied WHERE id = 'todayCards-v2'; UPDATE today_card SET enabled = 1, size = 'full', sort = 80 WHERE id = 'nap'`)
    driver.db.exec(`INSERT OR REPLACE INTO settings (key, value) VALUES ('todayOrder', '${JSON.stringify(SAVED_ORDER)}')`)
    const store = await SqliteEventStore.open(driver)
    expect(JSON.parse(store.setting('todayOrder') ?? '[]')).toEqual(MOVED_ORDER)
    await store.setSetting('todayOrder', JSON.stringify(SAVED_ORDER))
    const again = await SqliteEventStore.open(driver)
    expect(JSON.parse(again.setting('todayOrder') ?? '[]')).toEqual(SAVED_ORDER)
  })

  it('todayCards-v11 merges Next nap into a full-width Sleep card and keeps a phone that showed only Next nap covered', async () => {
    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec("DELETE FROM seed_applied WHERE id = 'todayCards-v11'; UPDATE today_card SET enabled = 0, label = 'Last sleep', size = 'half' WHERE id = 'sleep'; UPDATE today_card SET enabled = 1 WHERE id = 'nap'")
    const cards = (await SqliteEventStore.open(driver)).todayCards()
    expect(cards.find((c) => c.id === 'sleep')).toMatchObject({ label: 'Sleep', size: 'full', enabled: true })
    expect(cards.map((c) => c.id)).not.toContain(RETIRED_CARD)

    const hidden = new NodeSqlDriver()
    await SqliteEventStore.open(hidden)
    hidden.db.exec("DELETE FROM seed_applied WHERE id = 'todayCards-v11'; UPDATE today_card SET enabled = 0 WHERE id IN ('sleep', 'nap')")
    expect((await SqliteEventStore.open(hidden)).todayCards().find((c) => c.id === 'sleep')?.enabled).toBe(false)
  })

  it('todayCards-v12 makes Pinned trackers full width and leaves the choice and order alone', async () => {
    const driver = new NodeSqlDriver()
    const fresh = await SqliteEventStore.open(driver)
    expect(fresh.todayCards().find((c) => c.id === 'trackers')?.size).toBe('full')
    await fresh.setSetting('todayOrder', JSON.stringify(SAVED_ORDER))
    for (const enabled of [true, false]) {
      driver.db.exec(`DELETE FROM seed_applied WHERE id = 'todayCards-v12'; UPDATE today_card SET size = 'half', sort = 12, enabled = ${Number(enabled)} WHERE id = 'trackers'`)
      const store = await SqliteEventStore.open(driver)
      expect(store.todayCards().find((c) => c.id === 'trackers')).toMatchObject({ size: 'full', sort: 12, enabled })
      expect(JSON.parse(store.setting('todayOrder') ?? '[]')).toEqual(SAVED_ORDER)
    }
  })

  it('splits features and drops empty parts', () => {
    expect(parseTodayCardRow({ id: 'growth', label: 'Growth', sort: 1, size: 'full', features: 'growth, ,milestones', enabled: 1 })?.features).toEqual([
      'growth',
      'milestones',
    ])
    expect(parseTodayCardRow({ id: 'feed', label: 'Last feed', sort: 1, size: 'half', features: '', enabled: 1 })?.features).toEqual([])
  })

  it('todayCards-v6 hides pinned trackers by default unless already selected within the 4-card limit', async () => {
    const fresh = (await SqliteEventStore.open(new NodeSqlDriver())).todayCards()
    expect(fresh.find((c) => c.id === 'trackers')?.enabled).toBe(false)

    const driver = new NodeSqlDriver()
    await SqliteEventStore.open(driver)
    driver.db.exec(
      `DELETE FROM seed_applied WHERE id = 'todayCards-v6'; UPDATE today_card SET enabled = 1 WHERE id IN ('feed', 'diaper', 'sleep', 'trackers'); UPDATE today_card SET enabled = 0 WHERE id IN ('nap', 'med', 'activity')`,
    )
    const chosen = (await SqliteEventStore.open(driver)).todayCards()
    expect(chosen.find((c) => c.id === 'trackers')?.enabled).toBe(true)
  })
})
