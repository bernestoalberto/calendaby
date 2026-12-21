import { describe, expect, it, vi } from 'vitest'
import { keepsForm, stopSavedLogTimer, tabChanged } from './logEntry'

describe('tabChanged', () => {
  it('asks for a fresh entry when the Log tab changes by any route', () => {
    expect(tabChanged('diaper', 'feed')).toBe(true)
    expect(tabChanged('feed', 'breast')).toBe(true)
  })

  it('keeps the entry while the tab stays the same', () => {
    expect(tabChanged('diaper', 'diaper')).toBe(false)
  })
})

describe('keepsForm', () => {
  it('keeps what was typed between Nursing and Pumping, which share one card', () => {
    expect(keepsForm('breast', 'pump')).toBe(true)
    expect(keepsForm('pump', 'breast')).toBe(true)
  })

  it('does not keep it between other tabs', () => {
    expect(keepsForm('feed', 'breast')).toBe(false)
    expect(keepsForm('pump', 'activity')).toBe(false)
  })
})

describe('stopSavedLogTimer', () => {
  it('cancels the running pump or activity stopwatch when its entry is saved', () => {
    const cancel = vi.fn()
    stopSavedLogTimer('pump', { pump: 5 }, cancel)
    stopSavedLogTimer('activity', { activity: 7 }, cancel)
    expect(cancel).toHaveBeenNthCalledWith(1, 'pump', 'cancel')
    expect(cancel).toHaveBeenNthCalledWith(2, 'activity', 'cancel')
  })

  it('leaves other tabs and stopped stopwatches alone', () => {
    const cancel = vi.fn()
    stopSavedLogTimer('feed', { pump: 5 }, cancel)
    stopSavedLogTimer('pump', {}, cancel)
    expect(cancel).not.toHaveBeenCalled()
  })
})
