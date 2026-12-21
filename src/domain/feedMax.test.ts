import { describe, expect, it } from 'vitest'
import { DEFAULT_FEED_MAX, FEED_MAX_CEILING, parseFeedMax, parseFeedMaxInput } from './feedMax'

describe('feedMax', () => {
  it('starts at 12 oz / 360 mL when nothing is stored', () => {
    expect(parseFeedMax(() => undefined)).toEqual(DEFAULT_FEED_MAX)
  })

  it('reads the stored limits and falls back per unit when one is unreadable', () => {
    expect(parseFeedMax((k) => ({ feedMaxOz: '10', feedMaxMl: 'lots' })[k])).toEqual({ oz: 10, ml: DEFAULT_FEED_MAX.ml })
  })

  it('accepts only what a saved entry can hold', () => {
    expect(parseFeedMaxInput('13', 'oz')).toBe(13)
    expect(parseFeedMaxInput('13.5', 'oz')).toBeUndefined()
    expect(parseFeedMaxInput(String(FEED_MAX_CEILING.ml), 'ml')).toBe(400)
    expect(parseFeedMaxInput('401', 'ml')).toBeUndefined()
    expect(parseFeedMaxInput('1', 'oz')).toBeUndefined()
    expect(parseFeedMaxInput('', 'ml')).toBeUndefined()
    expect(parseFeedMaxInput('9.3', 'oz')).toBe(9.5)
  })
})
