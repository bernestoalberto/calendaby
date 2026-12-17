import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { DEFAULT_CHILD_ID, eventsForChild } from './children'

describe('multi-child filtering', () => {
  it('migrates legacy events without childId to the primary child', () => {
    const events: BabyEvent[] = [
      { id: '1', kind: 'diaper', at: 1000, loggedBy: 'Dad', contents: 'wet' },
      { id: '2', kind: 'diaper', at: 2000, loggedBy: 'Dad', childId: 'leo', contents: 'dirty' },
    ]
    expect(eventsForChild(events, DEFAULT_CHILD_ID).map((e) => e.id)).toEqual(['1'])
    expect(eventsForChild(events, 'leo').map((e) => e.id)).toEqual(['2'])
  })
})
