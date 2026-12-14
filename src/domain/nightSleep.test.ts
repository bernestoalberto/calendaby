import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { DEFAULT_NIGHT_SLEEP_CONFIG, nightSleepId, parseNightSleepConfig, planNightSleep } from './nightSleep'
import { DEFAULT_SCHEDULE } from './schedule'

const at = (day: number, hh: number, mm = 0) => new Date(2026, 11, day, hh, mm).getTime()
const sleep = (id: string, phase: 'start' | 'end', t: number): BabyEvent => ({ id, kind: 'sleep', phase, at: t, loggedBy: 'Mom' })
const config = { ...DEFAULT_NIGHT_SLEEP_CONFIG, lookbackNights: 1 }
const plan = (events: BabyEvent[], now: number, c = config, night = 10) =>
  planNightSleep(events, DEFAULT_SCHEDULE, now, 'c1', c).filter((p) => p.id.endsWith(`-12-${night}`))

describe('planNightSleep', () => {
  it('records nothing before night start', () => {
    expect(plan([], at(10, 18, 59))).toEqual([])
  })

  it('records the start at night start once it has passed', () => {
    expect(plan([], at(10, 19, 5))).toEqual([{ id: nightSleepId('c1', new Date(2026, 11, 10), 'start'), at: at(10, 19), phase: 'start' }])
  })

  it('records the wake at day start after the grace', () => {
    expect(plan([], at(11, 7, 30)).map((p) => p.phase)).toEqual(['start'])
    expect(plan([], at(11, 8, 1))).toEqual([
      { id: nightSleepId('c1', new Date(2026, 11, 10), 'start'), at: at(10, 19), phase: 'start' },
      { id: nightSleepId('c1', new Date(2026, 11, 10), 'end'), at: at(11, 7), phase: 'end' },
    ])
  })

  it('leaves a night alone when the parent logged sleep in it', () => {
    const events = [sleep('a', 'start', at(10, 19, 40)), sleep('b', 'end', at(11, 6, 50))]
    expect(plan(events, at(11, 9))).toEqual([])
  })

  it('adds only the wake when the parent logged the bedtime but not the wake', () => {
    const events = [sleep('a', 'start', at(10, 19, 40))]
    expect(plan(events, at(11, 9))).toEqual([{ id: nightSleepId('c1', new Date(2026, 11, 10), 'end'), at: at(11, 7), phase: 'end' }])
  })

  it('does not add a start when the baby is already asleep at night start', () => {
    expect(plan([sleep('a', 'start', at(10, 18, 30))], at(10, 21))).toEqual([])
  })

  it('does not add a wake when the parent woke the baby after day start but within the grace', () => {
    const events = [sleep('a', 'start', at(10, 19, 40)), sleep('b', 'end', at(11, 7, 30))]
    expect(plan(events, at(11, 9))).toEqual([])
  })

  it('fills the last nights when the app was closed, and nothing when it is off', () => {
    const three = { ...config, lookbackNights: 3 }
    expect(planNightSleep([], DEFAULT_SCHEDULE, at(12, 12), 'c1', three)).toHaveLength(6)
    expect(planNightSleep([], DEFAULT_SCHEDULE, at(12, 12), 'c1', { ...three, enabled: false })).toEqual([])
  })
})

describe('parseNightSleepConfig', () => {
  it('defaults to on and clamps unreadable values', () => {
    expect(parseNightSleepConfig(() => undefined)).toEqual(DEFAULT_NIGHT_SLEEP_CONFIG)
    expect(parseNightSleepConfig((k) => ({ autoNightSleep: 'off', autoNightEndGraceMin: '999' })[k]).enabled).toBe(false)
    expect(parseNightSleepConfig((k) => ({ autoNightEndGraceMin: '999' })[k])?.endGraceMin).toBe(60)
  })
})
