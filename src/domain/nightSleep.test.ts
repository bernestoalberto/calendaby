import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { DEFAULT_NIGHT_SLEEP_CONFIG, NIGHT_SLEEP_NOTE, nightSleepId, parseNightSleepConfig, planNightSleep, removedMark, unwrittenNightSleep, withoutSupersededWakes } from './nightSleep'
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

  it('does not add a wake when the parent logged a later one, past the grace', () => {
    const events = [sleep('a', 'start', at(11, 6)), sleep('b', 'end', at(11, 8, 10))]
    expect(plan(events, at(11, 10))).toEqual([])
  })

  it('still adds the wake when the next wake logged belongs to a later night', () => {
    const events = [sleep('a', 'start', at(10, 19, 40)), sleep('b', 'end', at(11, 19, 30))]
    expect(plan(events, at(11, 21)).map((p) => p.phase)).toEqual(['end'])
  })

  it('does not let a wake hours after day start count for the night', () => {
    const events = [sleep('a', 'start', at(10, 19, 40)), sleep('b', 'end', at(11, 14))]
    expect(plan(events, at(11, 15)).map((p) => p.phase)).toEqual(['end'])
  })

  it('adds no wake that would be removed again: the parent woke the baby early and a nap is running', () => {
    const events = [sleep('a', 'start', at(10, 19, 40)), sleep('b', 'end', at(11, 6, 30)), sleep('c', 'start', at(11, 7, 30))]
    expect(plan(events, at(11, 9))).toEqual([])
  })

  it('fills the last nights when the app was closed, and nothing when it is off', () => {
    const three = { ...config, lookbackNights: 3 }
    expect(planNightSleep([], DEFAULT_SCHEDULE, at(12, 12), 'c1', three)).toHaveLength(6)
    expect(planNightSleep([], DEFAULT_SCHEDULE, at(12, 12), 'c1', { ...three, enabled: false })).toEqual([])
  })
})

describe('withoutSupersededWakes', () => {
  const autoWake: BabyEvent = { ...sleep(nightSleepId('c1', new Date(2026, 11, 10), 'end'), 'end', at(11, 7)), note: NIGHT_SLEEP_NOTE }
  const down = sleep('a', 'start', at(10, 19, 40))
  const hidden = (...events: BabyEvent[]) => !withoutSupersededWakes(events).includes(autoWake)

  it('leaves out the automatic wake once the parent logs a later one', () => {
    expect(hidden(down, autoWake, sleep('b', 'end', at(11, 8, 10)))).toBe(true)
  })

  it('leaves out the automatic wake once the parent logs an earlier one', () => {
    expect(hidden(down, sleep('b', 'end', at(11, 6, 30)), autoWake)).toBe(true)
  })

  it('keeps it when it is the only wake, or the parent logged another sleep after it', () => {
    expect(hidden(down, autoWake)).toBe(false)
    expect(hidden(down, autoWake, sleep('c', 'start', at(11, 9)), sleep('d', 'end', at(11, 10)))).toBe(false)
  })

  it('keeps it when the next wake is hours later', () => {
    expect(hidden(down, autoWake, sleep('b', 'end', at(11, 14)))).toBe(false)
  })

  it('keeps one the parent rewrote', () => {
    const theirs: BabyEvent = { ...autoWake, note: 'slept in' }
    expect(withoutSupersededWakes([down, theirs, sleep('b', 'end', at(11, 8, 10))])).toContain(theirs)
  })

  it('leaves it out when the sleep it ended has been deleted', () => {
    expect(hidden(autoWake)).toBe(true)
  })

  it('leaves out the automatic night once the parent logs their own over it, so no start is left without a wake', () => {
    const autoStart: BabyEvent = { ...sleep(nightSleepId('c1', new Date(2026, 11, 10), 'start'), 'start', at(10, 19)), note: NIGHT_SLEEP_NOTE }
    const theirs = [sleep('p1', 'start', at(10, 20, 30)), sleep('p2', 'end', at(11, 6))]
    expect(withoutSupersededWakes([autoStart, ...theirs, autoWake])).toEqual(theirs)
  })

  it('leaves out the automatic night when the parent\'s own sleep runs across it', () => {
    const autoStart: BabyEvent = { ...sleep(nightSleepId('c1', new Date(2026, 11, 10), 'start'), 'start', at(10, 19)), note: NIGHT_SLEEP_NOTE }
    const early = [sleep('p1', 'start', at(10, 18, 30)), sleep('p2', 'end', at(11, 6))]
    expect(withoutSupersededWakes([autoStart, ...early, autoWake])).toEqual(early)
    const late = [sleep('p3', 'start', at(11, 1)), sleep('p4', 'end', at(11, 16))]
    expect(withoutSupersededWakes([autoStart, ...late, autoWake])).toEqual(late)
  })

  it('keeps the automatic wake when the parent logged only when they fell asleep, so that sleep still ends', () => {
    const autoStart: BabyEvent = { ...sleep(nightSleepId('c1', new Date(2026, 11, 10), 'start'), 'start', at(10, 19)), note: NIGHT_SLEEP_NOTE }
    const theirs = sleep('p1', 'start', at(10, 20, 30))
    expect(withoutSupersededWakes([autoStart, theirs, autoWake])).toEqual([theirs, autoWake])
  })

  it('keeps an automatic start that a wake follows', () => {
    const autoStart: BabyEvent = { ...sleep(nightSleepId('c1', new Date(2026, 11, 10), 'start'), 'start', at(10, 19)), note: NIGHT_SLEEP_NOTE }
    expect(withoutSupersededWakes([autoStart, autoWake])).toEqual([autoStart, autoWake])
  })

  it('leaves every other entry as it was, in the same order', () => {
    const later = sleep('b', 'end', at(11, 8, 10))
    expect(withoutSupersededWakes([later, autoWake, down])).toEqual([later, down])
  })
})

describe('unwrittenNightSleep', () => {
  const wake = { id: 'auto-night-end-c1-2026-12-10', at: at(11, 7), phase: 'end' as const }
  const again = `${wake.id}-again`

  it('skips what was written before, so a deleted entry stays deleted', () => {
    expect(unwrittenNightSleep([wake], new Set())).toEqual([wake])
    expect(unwrittenNightSleep([wake], new Set([wake.id]))).toEqual([])
  })

  it('writes a wake an earlier build removed under a new id, once: the server does not take a deleted id back', () => {
    const removed = [wake.id, removedMark(wake.id)]
    expect(unwrittenNightSleep([wake], new Set(removed))).toEqual([{ ...wake, id: again }])
    expect(unwrittenNightSleep([wake], new Set([...removed, again]))).toEqual([])
  })
})

describe('parseNightSleepConfig', () => {
  it('defaults to on and clamps unreadable values', () => {
    expect(parseNightSleepConfig(() => undefined)).toEqual(DEFAULT_NIGHT_SLEEP_CONFIG)
    expect(parseNightSleepConfig((k) => ({ autoNightSleep: 'off', autoNightEndGraceMin: '999' })[k]).enabled).toBe(false)
    expect(parseNightSleepConfig((k) => ({ autoNightEndGraceMin: '999' })[k])?.endGraceMin).toBe(60)
  })
})
