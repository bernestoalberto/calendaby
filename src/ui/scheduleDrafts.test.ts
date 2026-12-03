import { describe, expect, it } from 'vitest'
import { changedNapLength, changedWakeWindows } from './scheduleDrafts'

describe('changedWakeWindows', () => {
  it('saves nothing when blank fields are left blank', () => {
    expect(changedWakeWindows('', [null, null, null, null])).toBeUndefined()
    expect(changedWakeWindows(',,,', [null, null, null, null])).toBeUndefined()
  })

  it('saves nothing when the windows are the same', () => {
    expect(changedWakeWindows('90,,,180', [90, null, null, 180])).toBeUndefined()
  })

  it('returns the new value, including a cleared one', () => {
    expect(changedWakeWindows('', [90, null, null, null])).toBe('90,,,')
    expect(changedWakeWindows('90,,,', [null, null, null, null])).toBe('')
  })
})

describe('changedNapLength', () => {
  it('saves nothing when unchanged', () => {
    expect(changedNapLength('', null)).toBeUndefined()
    expect(changedNapLength('45', 45)).toBeUndefined()
  })

  it('returns the new value, including a cleared one', () => {
    expect(changedNapLength('', 45)).toBe('45')
    expect(changedNapLength('45', null)).toBe('')
  })
})
