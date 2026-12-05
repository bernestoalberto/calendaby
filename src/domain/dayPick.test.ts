import { describe, expect, it } from 'vitest'
import { addDays, startOfDay } from './analytics'
import { MIN_PICK_YEAR, pickDay, summaryEnd } from './dayPick'

const NOW = new Date(2026, 11, 5, 14, 30).getTime()
const TODAY = startOfDay(NOW)

describe('pickDay', () => {
  it('reads YYYY-MM-DD as a local date, not UTC midnight', () => {
    expect(pickDay('2026-12-01', NOW)).toBe(new Date(2026, 11, 1).getTime())
  })

  it.each(['', '2026-12', '2026-1', 'not a date', '2026-13-01', '2026-02-30'])('ignores %j', (value) => {
    expect(pickDay(value, NOW)).toBeNull()
  })

  it.each(['0002-11-18', '0020-11-18', '0202-11-18', '1999-11-18'])('ignores the half-typed or implausible year in %s', (value) => {
    expect(pickDay(value, NOW)).toBeNull()
  })

  it('accepts the first plausible year', () => {
    expect(pickDay(`${MIN_PICK_YEAR}-01-01`, NOW)).toBe(new Date(MIN_PICK_YEAR, 0, 1).getTime())
  })

  it('clamps a future day to today', () => {
    expect(pickDay('2027-01-09', NOW)).toBe(TODAY)
  })
})

describe('summaryEnd', () => {
  it('ends a past day inside that day, so its totals are not zero', () => {
    const past = addDays(TODAY, -2)
    const end = summaryEnd(past, NOW)
    expect(startOfDay(end)).toBe(past)
    expect(end).toBe(addDays(past, 1) - 1)
  })

  it('ends today at now', () => {
    expect(summaryEnd(TODAY, NOW)).toBe(NOW)
  })
})
