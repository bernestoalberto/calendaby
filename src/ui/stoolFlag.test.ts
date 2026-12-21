import { describe, expect, it } from 'vitest'
import { DEFAULT_RED_FLAGS } from '../knowledge/red-flags.seed'
import { stoolFlag } from './stoolFlag'

const NEWBORN_WEEKS = 3

describe('stoolFlag', () => {
  it('stays quiet for normal poop, including yellow in a newborn (jaundice is about skin, not stool)', () => {
    expect(stoolFlag({ stoolColor: 'Yellow', stoolTexture: 'Seedy' }, NEWBORN_WEEKS, DEFAULT_RED_FLAGS)).toBeUndefined()
    expect(stoolFlag({ stoolColor: 'Green', stoolTexture: 'Runny' }, NEWBORN_WEEKS, DEFAULT_RED_FLAGS)).toBeUndefined()
    expect(stoolFlag({ stoolColor: '', stoolTexture: '' }, NEWBORN_WEEKS, DEFAULT_RED_FLAGS)).toBeUndefined()
  })

  it('notes black, red or white stool with the stool flag', () => {
    for (const stoolColor of ['Black', 'Red', 'White/grey']) {
      expect(stoolFlag({ stoolColor, stoolTexture: 'Soft' }, NEWBORN_WEEKS, DEFAULT_RED_FLAGS)?.id).toBe('stool-colour')
    }
  })

  it('still notes a long custom colour label followed by a texture', () => {
    expect(stoolFlag({ stoolColor: 'Dark red-brown streaks', stoolTexture: 'Runny' }, NEWBORN_WEEKS, DEFAULT_RED_FLAGS)?.id).toBe('stool-colour')
  })
})
