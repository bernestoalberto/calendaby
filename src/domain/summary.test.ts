import { describe, expect, it } from 'vitest'
import type { BabyEvent, DraftEvent } from './events'
import { DEFAULT_SCHEDULE, type Schedule } from './schedule'
import { formatMinutes, sleepSessions, summarizeDay } from './summary'

const at = (h: number, m = 0, day = 22) => new Date(2026, 9, day, h, m).getTime()
let n = 0
const ev = (e: DraftEvent): BabyEvent => ({ ...e, id: `e${n++}`, loggedBy: 'dad' })

describe('summarizeDay', () => {
  it('totals feeds, diapers and splits day/night sleep since midnight', () => {
    const events = [
      ev({ kind: 'sleep', at: at(20, 0, 21), phase: 'start' }),
      ev({ kind: 'sleep', at: at(2), phase: 'end' }),
      ev({ kind: 'feed', at: at(2, 10), method: 'bottle', amountMl: 120 }),
      ev({ kind: 'feed', at: at(6), method: 'breast', side: 'left' }),
      ev({ kind: 'diaper', at: at(6, 5), contents: 'both' }),
      ev({ kind: 'diaper', at: at(9), contents: 'wet' }),
      ev({ kind: 'sleep', at: at(9, 30), phase: 'start' }),
    ]
    expect(summarizeDay(events, new Date(at(10)), DEFAULT_SCHEDULE)).toEqual({
      feeds: 2,
      feedMl: 120,
      sleepMinutes: 150,
      daySleepMinutes: 30,
      nightSleepMinutes: 120,
      naps: 1,
      wet: 2,
      dirty: 1,
      changes: 2,
      tummyMinutes: 0,
      pumpMl: 0,
    })
  })

  it('counts only daytime sleeps as naps and follows custom day/night schedule', () => {
    const events = [
      ev({ kind: 'sleep', at: at(18, 0), phase: 'start' }),
      ev({ kind: 'sleep', at: at(19, 30), phase: 'end' }),
    ]
    // Default (night at 19:00): 60m day, 30m night, 1 nap (started at 18:00)
    expect(summarizeDay(events, new Date(at(20)), DEFAULT_SCHEDULE)).toMatchObject({
      daySleepMinutes: 60,
      nightSleepMinutes: 30,
      sleepMinutes: 90,
      naps: 1,
    })
    // Night at 18:00: 0m day, 90m night, 0 naps
    const earlyNight: Schedule = { ...DEFAULT_SCHEDULE, nightStartMin: 18 * 60 }
    expect(summarizeDay(events, new Date(at(20)), earlyNight)).toMatchObject({
      daySleepMinutes: 0,
      nightSleepMinutes: 90,
      sleepMinutes: 90,
      naps: 0,
    })
  })

  it('totals tummy time and pumped milk, ignoring yesterday', () => {
    const events = [
      ev({ kind: 'activity', at: at(20, 0, 21), type: 'tummy', durationMin: 30 }),
      ev({ kind: 'activity', at: at(8), type: 'tummy', durationMin: 6 }),
      ev({ kind: 'activity', at: at(9), type: 'tummy', durationMin: 3 }),
      ev({ kind: 'activity', at: at(9, 30), type: 'bath', durationMin: 15 }),
      ev({ kind: 'pump', at: at(7), amountMl: 90 }),
      ev({ kind: 'pump', at: at(9), amountMl: 60, side: 'both' }),
    ]
    expect(summarizeDay(events, new Date(at(10)), DEFAULT_SCHEDULE)).toMatchObject({ tummyMinutes: 9, pumpMl: 150, feeds: 0 })
  })

  it('formats minutes', () => {
    expect(formatMinutes(45)).toBe('45m')
    expect(formatMinutes(120)).toBe('2h')
    expect(formatMinutes(150)).toBe('2h 30m')
  })
})

describe('sleepSessions', () => {
  it('pairs starts with ends and leaves the last one open', () => {
    const events = [
      ev({ kind: 'sleep', at: at(1), phase: 'end' }),
      ev({ kind: 'sleep', at: at(2), phase: 'start' }),
      ev({ kind: 'sleep', at: at(3), phase: 'end' }),
      ev({ kind: 'sleep', at: at(5), phase: 'start' }),
    ]
    expect(sleepSessions(events)).toEqual([{ start: at(2), end: at(3) }, { start: at(5) }])
  })
})

describe('a day counted from another time', () => {
  const from7: Schedule = { ...DEFAULT_SCHEDULE, countFromMin: 7 * 60 }
  const from19: Schedule = { ...DEFAULT_SCHEDULE, countFromMin: 19 * 60 }

  it('counts a 6 AM feed in yesterday and a 7 AM feed in today when the day starts at 7', () => {
    const events = [
      ev({ kind: 'feed', at: at(6), method: 'bottle', amountMl: 100 }),
      ev({ kind: 'feed', at: at(7), method: 'bottle', amountMl: 100 }),
    ]
    expect(summarizeDay(events, new Date(at(10)), from7).feeds).toBe(1)
    expect(summarizeDay(events, new Date(at(6, 30)), from7).feeds).toBe(1)
    expect(summarizeDay(events, new Date(at(6, 30, 23)), from7).feeds).toBe(1)
  })

  it('splits day and night sleep by the clock even when the counting day starts in the evening', () => {
    const events = [
      ev({ kind: 'sleep', at: at(20, 0, 21), phase: 'start' }),
      ev({ kind: 'sleep', at: at(6), phase: 'end' }),
      ev({ kind: 'sleep', at: at(9), phase: 'start' }),
      ev({ kind: 'sleep', at: at(10), phase: 'end' }),
    ]
    const s = summarizeDay(events, new Date(at(12)), from19)
    expect(s.nightSleepMinutes).toBe(600)
    expect(s.daySleepMinutes).toBe(60)
  })

  it('is the same as a calendar day when it starts at midnight', () => {
    const events = [ev({ kind: 'feed', at: at(0, 30), method: 'bottle', amountMl: 50 })]
    expect(summarizeDay(events, new Date(at(10)), DEFAULT_SCHEDULE)).toEqual(summarizeDay(events, new Date(at(10)), { ...DEFAULT_SCHEDULE, countFromMin: 0 }))
  })
})
