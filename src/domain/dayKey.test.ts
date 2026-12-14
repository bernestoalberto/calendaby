import { describe, expect, it } from 'vitest'
import { dayKey } from './dayKey'

describe('dayKey', () => {
  it('pads month and day to two digits', () => {
    expect(dayKey(new Date(2026, 2, 5, 8, 0))).toBe('2026-03-05')
  })

  it('names the local day across a year end', () => {
    expect(dayKey(new Date(2026, 11, 31, 23, 59))).toBe('2026-12-31')
    expect(dayKey(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01')
  })
})
