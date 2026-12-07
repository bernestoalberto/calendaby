import { beforeAll, describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { clampFeedAmount, feedGuidance, latestWeightG, MAX_FEED, MIN_FEED } from './feedGuidance'
import type { FeedAgeBand } from './feedGuidance.model'
import { SqliteEventStore } from './store'

let bands: FeedAgeBand[] = []

beforeAll(async () => {
  const store = await SqliteEventStore.open(new NodeSqlDriver())
  bands = await store.listFeedAgeBands()
})

describe('feedGuidance', () => {
  it('clamps feed amounts between 1–8 oz and 30–240 mL', () => {
    expect(clampFeedAmount(0, 'oz')).toBe(MIN_FEED.oz)
    expect(clampFeedAmount(12, 'oz')).toBe(MAX_FEED.oz)
    expect(clampFeedAmount(10, 'ml')).toBe(MIN_FEED.ml)
    expect(clampFeedAmount(360, 'ml')).toBe(MAX_FEED.ml)
  })

  it('scales recommendations by baby age from DB bands', () => {
    const newborn = feedGuidance({ ageWeeks: 1, unit: 'oz', bands })
    expect(newborn.min).toBe(1)
    expect(newborn.max).toBe(3)
    expect(newborn.basis).toBe('age')

    const older = feedGuidance({ ageWeeks: 30, unit: 'oz', bands })
    expect(older.min).toBe(6)
    expect(older.max).toBe(8)
  })

  it('uses weight and age together and stays within 1–8 oz', () => {
    const g = feedGuidance({ ageWeeks: 12, weightG: 6000, unit: 'oz', bands })
    expect(g.basis).toBe('weight_and_age')
    expect(g.suggested).toBeGreaterThanOrEqual(4)
    expect(g.suggested).toBeLessThanOrEqual(6)
    expect(g.note).toContain('Typical for age & weight')

    const heavy = feedGuidance({ ageWeeks: 40, weightG: 14000, unit: 'oz', bands })
    expect(heavy.suggested).toBeLessThanOrEqual(8)
  })

  it('reads latest weight measurement from events', () => {
    expect(latestWeightG(undefined)).toBeUndefined()
    expect(
      latestWeightG([
        { id: '1', kind: 'measure', at: 100, loggedBy: 'Mom', weightG: 5000 },
        { id: '2', kind: 'measure', at: 200, loggedBy: 'Mom', weightG: 6200 },
      ]),
    ).toBe(6200)
  })
})
