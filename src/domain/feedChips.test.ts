import { describe, expect, it } from 'vitest'
import { DEFAULT_FEED_MAX } from './feedMax'
import { DEFAULT_FEED_CHIPS, feedChipAmounts, parseFeedChips, parseTypedAmounts, startingMilk } from './feedChips'

const read = (m: Record<string, string>) => (k: string) => m[k]

describe('feed chips', () => {
  it('defaults to the first three quick picks and the last milk', () => {
    const c = parseFeedChips(() => undefined, DEFAULT_FEED_MAX)
    expect(c).toEqual(DEFAULT_FEED_CHIPS)
    expect(feedChipAmounts(c, 'oz', ['2', '4', '5', '6', '8'], DEFAULT_FEED_MAX)).toEqual(['2', '4', '5'])
  })

  it('uses the parent’s own list for the unit, dropping amounts that do not fit', () => {
    const c = parseFeedChips(read({ feedChipAmountsOz: '3, 4.5, 99, x', feedChipAmountsMl: '100' }), DEFAULT_FEED_MAX)
    expect(feedChipAmounts(c, 'oz', ['2'], DEFAULT_FEED_MAX)).toEqual(['3', '4.5'])
    expect(feedChipAmounts(c, 'ml', ['60'], DEFAULT_FEED_MAX)).toEqual(['100'])
  })

  it('hides the row when switched off and honours the count', () => {
    expect(feedChipAmounts(parseFeedChips(read({ feedChipsShow: 'off' }), DEFAULT_FEED_MAX), 'oz', ['2', '4'], DEFAULT_FEED_MAX)).toEqual([])
    expect(feedChipAmounts(parseFeedChips(read({ feedChipsDefaultCount: '5' }), DEFAULT_FEED_MAX), 'oz', ['2', '4', '5', '6', '8'], DEFAULT_FEED_MAX)).toHaveLength(5)
    expect(parseFeedChips(read({ feedChipsDefaultCount: '99' }), DEFAULT_FEED_MAX).defaultCount).toBe(3)
  })

  it('picks the starting milk', () => {
    expect(startingMilk('last', 'breastmilk')).toBe('breastmilk')
    expect(startingMilk('formula', 'breastmilk')).toBe('formula')
  })

  it('checks typed amounts', () => {
    expect(parseTypedAmounts('2, 3.5', 'oz', DEFAULT_FEED_MAX)).toEqual({ ok: true, amounts: ['2', '3.5'] })
    expect(parseTypedAmounts('2, 20', 'oz', DEFAULT_FEED_MAX).ok).toBe(false)
    expect(parseTypedAmounts('1,2,3,4,5,6,7', 'oz', DEFAULT_FEED_MAX).ok).toBe(false)
    expect(parseTypedAmounts('', 'ml', DEFAULT_FEED_MAX)).toEqual({ ok: true, amounts: [] })
  })
})
