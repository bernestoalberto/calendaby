import { describe, expect, it } from 'vitest'
import { PAST_WEEK_MS, RECENT_DAYS_MS } from './durations.js'

describe('shared look-back durations', () => {
  it('keeps the three-day and seven-day spans', () => {
    expect(RECENT_DAYS_MS).toBe(259_200_000)
    expect(PAST_WEEK_MS).toBe(604_800_000)
  })
})
