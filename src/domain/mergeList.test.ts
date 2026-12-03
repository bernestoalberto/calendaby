import { describe, expect, it } from 'vitest'
import { mergeList } from './mergeList'

describe('mergeList', () => {
  it('keeps the stored order and appends the sender additions', () => {
    expect(mergeList(['a', 'b', 'x'], ['a', 'b'], ['b', 'a', 'c'])).toEqual(['a', 'b', 'x', 'c'])
  })

  it('removes what the sender removed from its base', () => {
    expect(mergeList(['a', 'b', 'x'], ['a', 'b'], ['b'])).toEqual(['b', 'x'])
  })

  it('does not duplicate an addition already stored', () => {
    expect(mergeList(['a', 'c'], ['a'], ['a', 'c'])).toEqual(['a', 'c'])
  })

  it('matches exact strings only', () => {
    expect(mergeList(['Fussy'], ['Fussy'], ['fussy'])).toEqual(['fussy'])
  })

  it('is idempotent when replayed', () => {
    const once = mergeList(['a'], ['a'], ['a', 'b'])
    expect(mergeList(once, ['a'], ['a', 'b'])).toEqual(once)
  })

  it('accepts empty lists', () => {
    expect(mergeList([], [], [])).toEqual([])
    expect(mergeList(['a'], ['a'], [])).toEqual([])
  })
})
