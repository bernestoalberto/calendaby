import { describe, expect, it } from 'vitest'
import {
  DEFAULT_NAP_LENGTH_MIN,
  DEFAULT_SCHEDULE,
  activeWindow,
  atMinute,
  countDayStart,
  formatWakeWindows,
  isDaytime,
  minuteOfDay,
  parseClockMin,
  parseSchedule,
  type Schedule,
} from './schedule'

const at = (h: number, m = 0, day = 22) => new Date(2026, 9, day, h, m).getTime()

describe('parseClockMin', () => {
  it('parses valid HH:MM strings in 24-hour time', () => {
    expect(parseClockMin('00:00')).toBe(0)
    expect(parseClockMin('07:00')).toBe(420)
    expect(parseClockMin('19:30')).toBe(1170)
    expect(parseClockMin('23:59')).toBe(1439)
  })

  it('rejects malformed or out-of-range strings', () => {
    expect(parseClockMin(undefined)).toBeUndefined()
    expect(parseClockMin('')).toBeUndefined()
    expect(parseClockMin('7:00')).toBeUndefined()
    expect(parseClockMin('24:00')).toBeUndefined()
    expect(parseClockMin('12:60')).toBeUndefined()
    expect(parseClockMin('07:00 ')).toBeUndefined()
  })
})

describe('parseSchedule', () => {
  it('returns defaults when settings are empty or missing', () => {
    expect(parseSchedule({})).toEqual(DEFAULT_SCHEDULE)
    expect(parseSchedule({ dayStart: '', nightStart: '', wakeWindows: '', napLength: '' })).toEqual(DEFAULT_SCHEDULE)
  })

  it('parses valid day/night times, wake windows and nap length', () => {
    expect(
      parseSchedule({
        dayStart: '06:30',
        nightStart: '20:00',
        wakeWindows: '90,120,,150',
        napLength: '75',
      }),
    ).toEqual({
      dayStartMin: 6 * 60 + 30,
      nightStartMin: 20 * 60,
      wakeWindows: [90, 120, null, 150],
      napLength: 75,
    })
  })

  it('falls back BOTH dayStart and nightStart to defaults when dayStart >= nightStart', () => {
    expect(parseSchedule({ dayStart: '19:00', nightStart: '19:00' })).toMatchObject({
      dayStartMin: DEFAULT_SCHEDULE.dayStartMin,
      nightStartMin: DEFAULT_SCHEDULE.nightStartMin,
    })
    expect(parseSchedule({ dayStart: '20:00', nightStart: '07:00' })).toMatchObject({
      dayStartMin: DEFAULT_SCHEDULE.dayStartMin,
      nightStartMin: DEFAULT_SCHEDULE.nightStartMin,
    })
    expect(parseSchedule({ dayStart: '20:00' })).toMatchObject({
      dayStartMin: DEFAULT_SCHEDULE.dayStartMin,
      nightStartMin: DEFAULT_SCHEDULE.nightStartMin,
    })
  })

  it('resets all four wake windows to null if any slot is invalid or count is wrong', () => {
    expect(parseSchedule({ wakeWindows: '90,120' }).wakeWindows).toEqual([null, null, null, null])
    expect(parseSchedule({ wakeWindows: '10,120,130,150' }).wakeWindows).toEqual([null, null, null, null]) // < 15
    expect(parseSchedule({ wakeWindows: '90,721,130,150' }).wakeWindows).toEqual([null, null, null, null]) // > 720
    expect(parseSchedule({ wakeWindows: '090,120,130,150' }).wakeWindows).toEqual([null, null, null, null]) // leading 0
    expect(parseSchedule({ wakeWindows: '15,720,,' }).wakeWindows).toEqual([15, 720, null, null])
  })

  it('validates napLength between 10 and 240 inclusive', () => {
    expect(parseSchedule({ napLength: '10' }).napLength).toBe(10)
    expect(parseSchedule({ napLength: '240' }).napLength).toBe(240)
    expect(parseSchedule({ napLength: '9' }).napLength).toBeNull()
    expect(parseSchedule({ napLength: '241' }).napLength).toBeNull()
    expect(parseSchedule({ napLength: '060' }).napLength).toBeNull()
  })
})

describe('formatWakeWindows', () => {
  it('formats all-null as empty string and partial lists with commas', () => {
    expect(formatWakeWindows([null, null, null, null])).toBe('')
    expect(formatWakeWindows([90, null, 120, 150])).toBe('90,,120,150')
    expect(formatWakeWindows([null, null, null, 180])).toBe(',,,180')
  })
})

describe('minuteOfDay, atMinute, isDaytime', () => {
  it('computes minuteOfDay and atMinute including negative minutes without hour shift', () => {
    const midnight = at(0, 0, 22)
    expect(minuteOfDay(at(7, 30, 22))).toBe(450)
    expect(atMinute(midnight, 7 * 60 + 30)).toBe(at(7, 30, 22))
    // Negative minutes (e.g., nightStart 00:30 minus 60m = -30 -> previous day 23:30)
    expect(atMinute(midnight, -30)).toBe(at(23, 30, 21))
    expect(atMinute(midnight, -60)).toBe(at(23, 0, 21))
  })

  it('treats [dayStartMin, nightStartMin) as daytime (19:00 is night for default)', () => {
    expect(isDaytime(at(6, 59), DEFAULT_SCHEDULE)).toBe(false)
    expect(isDaytime(at(7, 0), DEFAULT_SCHEDULE)).toBe(true)
    expect(isDaytime(at(18, 59), DEFAULT_SCHEDULE)).toBe(true)
    expect(isDaytime(at(19, 0), DEFAULT_SCHEDULE)).toBe(false)
    expect(isDaytime(at(19, 30), DEFAULT_SCHEDULE)).toBe(false)
  })
})

describe('activeWindow', () => {
  const custom: Schedule = {
    dayStartMin: 7 * 60,
    nightStartMin: 19 * 60,
    wakeWindows: [90, 120, 150, 180],
    napLength: 60,
  }

  it('picks the nap slot matching dayNaps 0, 1, 2 and auto for nap 3+', () => {
    expect(activeWindow({ awakeSince: at(7, 0), dayNaps: 0, schedule: custom })).toEqual({ kind: 'nap', minutes: 90, napIndex: 0 })
    expect(activeWindow({ awakeSince: at(10, 0), dayNaps: 1, schedule: custom })).toEqual({ kind: 'nap', minutes: 120, napIndex: 1 })
    expect(activeWindow({ awakeSince: at(13, 0), dayNaps: 2, schedule: custom })).toEqual({ kind: 'nap', minutes: 150, napIndex: 2 })
    // 4th nap (dayNaps = 3) always uses automatic (minutes: null)
    expect(activeWindow({ awakeSince: at(14, 0), dayNaps: 3, schedule: custom, autoWakeMin: 90 })).toEqual({
      kind: 'nap',
      minutes: null,
      napIndex: 3,
    })
  })

  it('switches to bedtime when candidate lands at or after nightStart - napLength', () => {
    // cutoff = 19:00 - 60m = 18:00; awakeSince 15:30 + 150m = 18:00 -> bedtime
    expect(activeWindow({ awakeSince: at(15, 30), dayNaps: 2, schedule: custom })).toEqual({
      kind: 'bedtime',
      minutes: 180,
      napIndex: 2,
    })
    // awakeSince already >= cutoff
    expect(activeWindow({ awakeSince: at(18, 5), dayNaps: 1, schedule: custom })).toEqual({
      kind: 'bedtime',
      minutes: 180,
      napIndex: 1,
    })
  })

  it('falls back to usualNapMin then DEFAULT_NAP_LENGTH_MIN (60) for cutoff', () => {
    expect(DEFAULT_NAP_LENGTH_MIN).toBe(60)
    const noNapLen: Schedule = { ...custom, napLength: null }
    // usualNapMin = 90 -> cutoff = 17:30; awakeSince 15:10 + 150m = 17:40 >= 17:30 -> bedtime
    expect(activeWindow({ awakeSince: at(15, 10), dayNaps: 2, schedule: noNapLen, usualNapMin: 90 }).kind).toBe('bedtime')
    // no usualNapMin -> default 60m -> cutoff = 18:00; 15:10 + 150m = 17:40 < 18:00 -> nap
    expect(activeWindow({ awakeSince: at(15, 10), dayNaps: 2, schedule: noNapLen }).kind).toBe('nap')
  })

  it('checks bedtime window when both nap slot and autoWakeMin are absent', () => {
    const bedOnly: Schedule = { dayStartMin: 7 * 60, nightStartMin: 19 * 60, wakeWindows: [null, null, null, 180], napLength: 60 }
    // awakeSince 15:30 + 180m = 18:30 >= 18:00 -> bedtime
    expect(activeWindow({ awakeSince: at(15, 30), dayNaps: 2, schedule: bedOnly })).toEqual({
      kind: 'bedtime',
      minutes: 180,
      napIndex: 2,
    })
    // awakeSince 14:00 + 180m = 17:00 < 18:00 -> nap (minutes: null)
    expect(activeWindow({ awakeSince: at(14, 0), dayNaps: 2, schedule: bedOnly })).toEqual({
      kind: 'nap',
      minutes: null,
      napIndex: 2,
    })
  })
})

describe('countDayStart', () => {
  const ms = (d: number, h: number, m = 0) => new Date(2026, 9, d, h, m).getTime()
  it('is local midnight by default', () => {
    expect(countDayStart(ms(22, 15), DEFAULT_SCHEDULE)).toBe(ms(22, 0))
  })
  it('is today at the set time once it has passed, yesterday before it', () => {
    const s = { ...DEFAULT_SCHEDULE, countFromMin: 7 * 60 }
    expect(countDayStart(ms(22, 7), s)).toBe(ms(22, 7))
    expect(countDayStart(ms(22, 6, 59), s)).toBe(ms(21, 7))
  })
  it('reads the setting and ignores nonsense', () => {
    expect(parseSchedule({ countFrom: '07:00' }).countFromMin).toBe(420)
    expect(parseSchedule({ countFrom: 'x' }).countFromMin).toBeUndefined()
    expect(parseSchedule({}).countFromMin).toBeUndefined()
  })
})
