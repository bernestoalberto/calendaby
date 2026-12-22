import { beforeEach, describe, expect, it } from 'vitest'
import type { BabyEvent } from '../src/domain/events.js'
import { openShared, type SharedStore } from './household.js'
import { NO_HOUSEHOLD_REPLY } from './voice.js'
import { NO_OUTLOOK_REPLY, voiceNext, voiceToday } from './voiceAnswers.js'

// 3:30 PM in New York (UTC-5 in December).
const NOW = new Date('2026-12-22T20:30:00Z')
const request = (userId = 'dad') => ({ userId, now: NOW, source: 'gemini' as const })

let store: SharedStore
let household: string

const put = (...events: BabyEvent[]) => store.putEvents(household, events)
const settings = (values: Record<string, string>) =>
  store.syncSettings(
    household,
    Object.entries(values).map(([key, value]) => ({ key: key as 'baby', value, onlyIfMissing: false })),
  )

beforeEach(async () => {
  store = await openShared({ url: ':memory:' })
  household = await store.ensureHousehold('dad', 'Ernesto')
  await settings({ timeZone: 'America/New_York', unit: 'oz', baby: 'Mia' })
})

describe('voiceToday', () => {
  it('says the last feed, an open sleep and the totals for the household day', async () => {
    await put(
      { id: 'yesterday', kind: 'feed', method: 'bottle', amountMl: 90, at: Date.parse('2026-12-22T04:00:00Z'), loggedBy: 'Dad' },
      { id: 'wet', kind: 'diaper', contents: 'wet', at: Date.parse('2026-12-22T17:00:00Z'), loggedBy: 'Dad' },
      { id: 'feed', kind: 'feed', method: 'bottle', amountMl: 120, at: Date.parse('2026-12-22T18:20:00Z'), loggedBy: 'Dad' },
      { id: 'nap', kind: 'sleep', phase: 'start', at: Date.parse('2026-12-22T19:50:00Z'), loggedBy: 'Dad' },
    )
    expect(await voiceToday(store, request())).toBe(
      'Last feed was 2 hours 10 minutes ago, a 4 ounce bottle at 1:20 PM. Mia has been asleep since 2:50 PM. ' +
        'Today so far: 1 feed, 4 ounces in bottles, 40 minutes of sleep, 1 wet diaper and 0 dirty diapers.',
    )
  })

  it('says there was no sleep rather than a length of none', async () => {
    await put({ id: 'wet', kind: 'diaper', contents: 'wet', at: Date.parse('2026-12-22T17:00:00Z'), loggedBy: 'Dad' })
    expect(await voiceToday(store, request())).toBe(
      'No feed logged in the last 2 days. Today so far: 0 feeds, no sleep, 1 wet diaper and 0 dirty diapers.',
    )
  })

  it('says when nothing is logged', async () => {
    expect(await voiceToday(store, request())).toBe('No feed logged in the last 2 days. Nothing else logged today.')
  })

  it('answers a user without a household', async () => {
    expect(await voiceToday(store, request('stranger'))).toBe(NO_HOUSEHOLD_REPLY)
  })
})

describe('voiceNext', () => {
  it('says when it cannot tell yet', async () => {
    expect(await voiceNext(store, request())).toBe(NO_OUTLOOK_REPLY)
  })

  it('gives the next times in the household time zone', async () => {
    await settings({ birth: '2026-10-01' })
    await put(
      { id: 'feed', kind: 'feed', method: 'bottle', amountMl: 120, at: Date.parse('2026-12-22T19:00:00Z'), loggedBy: 'Dad' },
      { id: 'down', kind: 'sleep', phase: 'start', at: Date.parse('2026-12-22T18:30:00Z'), loggedBy: 'Dad' },
      { id: 'up', kind: 'sleep', phase: 'end', at: Date.parse('2026-12-22T19:45:00Z'), loggedBy: 'Dad' },
    )
    expect(await voiceNext(store, request())).toBe('Nap 2: 3:45 PM to 4:15 PM.')
  })
})
