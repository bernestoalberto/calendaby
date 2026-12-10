import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events.js'
import { feedForecast } from './predictions.js'
import { outlook } from './outlook.js'
import { DEFAULT_SCHEDULE } from './schedule.js'
import { SEEDS } from './seeds.js'
import { DEFAULT_SOLIDS_CONFIG } from './solids.seed.js'
import {
  HEAD_CONTROL_MILESTONE_ID,
  hasHeadControl,
  lastMilk,
  lastMilkFeedMethod,
  parseSolidsConfig,
  solidsAdvice,
  solidsTipShown,
} from './solids.js'

const T = DEFAULT_SOLIDS_CONFIG
const HOUR = 3_600_000
const BASE_AT = 1_000_000

const feedAt = (at: number, method: string, milk?: string): BabyEvent =>
  ({ kind: 'feed', method, milk, at, loggedBy: 'Dad', id: `m${at}` }) as BabyEvent

describe('milk defaults skip solids', () => {
  const nursingThenSolids = [feedAt(BASE_AT, 'bottle', 'breastmilk'), feedAt(BASE_AT + HOUR, 'breast'), feedAt(BASE_AT + 2 * HOUR, 'solids')]

  it('lastMilk takes the milk of the last feed that has one, past a solids entry', () => {
    expect(lastMilk(nursingThenSolids)).toBe('breastmilk')
  })

  it('lastMilk is undefined when no feed names a milk', () => {
    expect(lastMilk([feedAt(BASE_AT, 'solids')])).toBeUndefined()
  })

  it('lastMilkFeedMethod skips solids', () => {
    expect(lastMilkFeedMethod(nursingThenSolids)).toBe('breast')
  })

  it('lastMilkFeedMethod is undefined with only solids', () => {
    expect(lastMilkFeedMethod([feedAt(BASE_AT, 'solids')])).toBeUndefined()
  })
})

describe('solidsAdvice', () => {
  it('says not before 4 months under the minimum age, as the parent call, with the CDC source', () => {
    const a = solidsAdvice(3, false, T)
    expect(a?.id).toBe('tooEarly')
    expect(a?.text).toBe(T.tooEarlyText)
    expect(a?.text).toMatch(/your call/i)
    expect(a?.source).toBe('cdcSolids')
  })

  it('recommends about 6 months from 4 to under 6', () => {
    expect(solidsAdvice(4, true, T)?.id).toBe('early')
    expect(solidsAdvice(5, false, T)?.id).toBe('early')
  })

  it('reminds about head control from 6 months when it is not marked', () => {
    expect(solidsAdvice(6, false, T)?.id).toBe('headControl')
    expect(solidsAdvice(9, false, T)?.text).toBe(T.headControlText)
  })

  it('says nothing from 6 months with head control, or without a birth date', () => {
    expect(solidsAdvice(6, true, T)).toBeUndefined()
    expect(solidsAdvice(undefined, false, T)).toBeUndefined()
  })

  it('every message says it is the parent call', () => {
    for (const text of [T.tooEarlyText, T.earlyText, T.headControlText]) expect(text).toMatch(/your call/i)
  })
})

describe('hasHeadControl', () => {
  const answer = (state: 'yes' | 'not_yet', at: number): BabyEvent =>
    ({ kind: 'milestone', milestoneId: HEAD_CONTROL_MILESTONE_ID, state, at, loggedBy: 'Dad', id: `m${at}` }) as BabyEvent

  it('reads the latest head control answer', () => {
    expect(hasHeadControl([])).toBe(false)
    expect(hasHeadControl([answer('yes', 1)])).toBe(true)
    expect(hasHeadControl([answer('yes', 1), answer('not_yet', 2)])).toBe(false)
  })
})

describe('parseSolidsConfig', () => {
  it('reads stored values within bounds', () => {
    const c = parseSolidsConfig((k) => ({ solidsMinMonths: '5', solidsReadyMonths: '7', solidsCardMaxMonths: '8', solidsEarlyText: 'Hi' })[k])
    expect([c.minMonths, c.readyMonths, c.cardMaxMonths, c.earlyText]).toEqual([5, 7, 8, 'Hi'])
  })

  it('falls back when out of range, out of order or blank', () => {
    expect(parseSolidsConfig(() => undefined)).toEqual(T)
    expect(parseSolidsConfig((k) => (k === 'solidsMinMonths' ? '99' : undefined)).minMonths).toBe(T.minMonths)
    const c = parseSolidsConfig((k) => ({ solidsMinMonths: '6', solidsReadyMonths: '5', solidsTooEarlyText: '  ' })[k])
    expect([c.minMonths, c.readyMonths, c.tooEarlyText]).toEqual([T.minMonths, T.readyMonths, T.tooEarlyText])
  })

  it('is seeded into settings by a new seed', () => {
    const seed = SEEDS.find((s) => s.id === 'solids-v1')
    expect(seed?.since).toBe(Infinity)
    expect(seed?.statements.join('\n')).toContain("'solidsMinMonths', '4'")
    expect(seed?.statements.join('\n')).toContain("'solidsReadyMonths', '6'")
    expect(seed?.statements.join('\n')).toContain("'solidsCardMaxMonths', '7'")
  })
})

describe('solids do not move the next milk feed', () => {
  const now = Date.UTC(2026, 11, 10, 15)
  const feed = (at: number, method = 'bottle'): BabyEvent =>
    ({ kind: 'feed', method, amountMl: 120, at, loggedBy: 'Dad', id: `f${at}` }) as BabyEvent
  const milk = [feed(now - 9 * HOUR), feed(now - 6 * HOUR), feed(now - 3 * HOUR)]

  it('feedForecast ignores a solids entry', () => {
    const withSolids = [...milk, feed(now - HOUR, 'solids')]
    expect(feedForecast(withSolids, now)).toEqual(feedForecast(milk, now))
  })

  it('outlook feed window ignores a solids entry', () => {
    const pick = (events: BabyEvent[]) => outlook(events, undefined, undefined, now, DEFAULT_SCHEDULE).items.find((i) => i.id === 'feed')
    expect(pick([...milk, feed(now - HOUR, 'solids')])).toEqual(pick(milk))
  })
})


describe('solidsTipShown', () => {
  const solidsFeed: BabyEvent = { id: 's1', at: 1_000, loggedBy: 'dad', kind: 'feed', method: 'solids', note: 'pear' }
  const bottle: BabyEvent = { id: 'b1', at: 1_000, loggedBy: 'dad', kind: 'feed', method: 'bottle', amountMl: 90 }

  it('shows from the minimum age to under the card maximum', () => {
    expect(solidsTipShown(T.minMonths - 1, [], T)).toBe(false)
    expect(solidsTipShown(T.minMonths, [bottle], T)).toBe(true)
    expect(solidsTipShown(T.cardMaxMonths - 1, [], T)).toBe(true)
    expect(solidsTipShown(T.cardMaxMonths, [], T)).toBe(false)
  })

  it('hides once solids are first logged, and without a birth date', () => {
    expect(solidsTipShown(T.minMonths, [solidsFeed], T)).toBe(false)
    expect(solidsTipShown(undefined, [], T)).toBe(false)
  })
})
