import { describe, expect, it } from 'vitest'
import { addSkipped, parseSkippedLedger, serialiseSkippedLedger } from './trackerSkipped'

const CAP = 10
const STORED_COUNT = 250
const STORED_CAP = 200
const ids = (n: number) => Array.from({ length: n }, (_, i) => `k${i}`)

describe('parseSkippedLedger', () => {
  it('reads a stored ledger', () => {
    expect(parseSkippedLedger('["a","b"]', CAP)).toEqual(['a', 'b'])
  })

  it('reads missing or corrupt storage as an empty ledger', () => {
    expect(parseSkippedLedger(undefined, CAP)).toEqual([])
    expect(parseSkippedLedger('{oops', CAP)).toEqual([])
    expect(parseSkippedLedger('{"a":1}', CAP)).toEqual([])
  })

  it('truncates an over-cap ledger to the newest cap ids', () => {
    const out = parseSkippedLedger(JSON.stringify(ids(STORED_COUNT)), STORED_CAP)
    expect(out).toEqual(ids(STORED_COUNT).slice(-STORED_CAP))
  })

  it('de-duplicates corrupt storage keeping the newest place, before capping', () => {
    expect(parseSkippedLedger('["a","b","a","c"]', CAP)).toEqual(['b', 'a', 'c'])
    expect(parseSkippedLedger('["x","a","a","a","b"]', 3)).toEqual(['x', 'a', 'b'])
  })

  it('falls back to the default cap when the cap is NaN, fractional or not positive', () => {
    const many = JSON.stringify(ids(STORED_COUNT))
    for (const bad of [Number.NaN, 0, -5, 2.5, Number.POSITIVE_INFINITY]) {
      expect(parseSkippedLedger(many, bad)).toEqual(ids(STORED_COUNT).slice(-STORED_CAP))
    }
    expect(addSkipped(['a'], 'b', 0)).toEqual(['a', 'b'])
  })

  it('drops non-strings first, then caps', () => {
    expect(parseSkippedLedger('["a",1,"b",null,"c","d"]', 3)).toEqual(['b', 'c', 'd'])
  })
})

describe('addSkipped', () => {
  it('appends a new key as newest', () => {
    expect(addSkipped(['a', 'b'], 'c', CAP)).toEqual(['a', 'b', 'c'])
  })

  it('moves a re-added key to newest instead of duplicating it', () => {
    expect(addSkipped(['a', 'b', 'c'], 'a', CAP)).toEqual(['b', 'c', 'a'])
  })

  it('drops the oldest when a new key fills a full ledger', () => {
    expect(addSkipped(['a', 'b', 'c'], 'd', 3)).toEqual(['b', 'c', 'd'])
  })

  it('drops nothing when an existing key is re-added to a full ledger', () => {
    expect(addSkipped(['a', 'b', 'c'], 'b', 3)).toEqual(['a', 'c', 'b'])
  })

  it('does not change the ledger it was given', () => {
    const ledger = ['a', 'b']
    addSkipped(ledger, 'a', CAP)
    expect(ledger).toEqual(['a', 'b'])
  })
})

describe('serialiseSkippedLedger', () => {
  it('writes every id without capping, and reads back the same', () => {
    const many = ids(STORED_COUNT)
    const raw = serialiseSkippedLedger(many)
    expect(JSON.parse(raw)).toEqual(many)
    expect(parseSkippedLedger(raw, STORED_COUNT)).toEqual(many)
  })
})
