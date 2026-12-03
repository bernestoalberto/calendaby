import { describe, expect, it } from 'vitest'
import { latestWidgetStatus, showWidgetPrompt } from './widgetPrompt'

const missing = { placed: false, canPin: true }
const placed = { placed: true, canPin: true }

describe('showWidgetPrompt', () => {
  it.each([
    ['unknown status', undefined, undefined, false],
    ['placed', placed, undefined, false],
    ['dismissed', missing, '1', false],
    ['not placed', missing, undefined, true],
    ['cannot pin', { placed: false, canPin: false }, undefined, true],
  ])('%s', (_name, status, dismissed, shown) => {
    expect(showWidgetPrompt(status, dismissed)).toBe(shown)
  })
})

describe('latestWidgetStatus', () => {
  it('ignores a read that finishes after a newer one', () => {
    const newer = latestWidgetStatus({ seq: 0 }, 2, placed)
    expect(latestWidgetStatus(newer, 1, missing)).toEqual({ seq: 2, status: placed })
  })

  it('keeps the last known status when a read fails', () => {
    const known = latestWidgetStatus({ seq: 0 }, 1, placed)
    expect(latestWidgetStatus(known, 2, undefined)).toEqual({ seq: 1, status: placed })
  })

  it('applies an older success when the newer read failed', () => {
    const failed = latestWidgetStatus({ seq: 0 }, 2, undefined)
    expect(latestWidgetStatus(failed, 1, missing)).toEqual({ seq: 1, status: missing })
  })
})
