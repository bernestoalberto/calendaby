import { describe, expect, it } from 'vitest'
import { tabChanged } from './logEntry'

describe('tabChanged', () => {
  it('asks for a fresh entry when the Log tab changes by any route', () => {
    expect(tabChanged('diaper', 'feed')).toBe(true)
    expect(tabChanged('feed', 'breast')).toBe(true)
  })

  it('keeps the entry while the tab stays the same', () => {
    expect(tabChanged('diaper', 'diaper')).toBe(false)
  })
})
