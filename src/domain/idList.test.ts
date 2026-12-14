import { describe, expect, it } from 'vitest'
import { parseIdList } from './idList'

describe('parseIdList', () => {
  it('reads a JSON array of ids', () => {
    expect(parseIdList('["a","b"]')).toEqual(['a', 'b'])
  })

  it('treats a missing or empty value as no ids', () => {
    expect(parseIdList(undefined)).toEqual([])
    expect(parseIdList('')).toEqual([])
  })

  it('drops non-string entries', () => {
    expect(parseIdList('["a",1,null,{"x":1},"b"]')).toEqual(['a', 'b'])
  })

  it('treats corrupt JSON or a non-array as no ids', () => {
    expect(parseIdList('{not json')).toEqual([])
    expect(parseIdList('{"a":1}')).toEqual([])
    expect(parseIdList('"a"')).toEqual([])
  })
})
