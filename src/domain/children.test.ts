import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import {
  activeChildProfile,
  addChildProfile,
  DEFAULT_CHILD_ID,
  eventsForChild,
  parseChildren,
  removeChildProfile,
  updateChildProfile,
} from './children'

const primary = {
  id: DEFAULT_CHILD_ID,
  name: 'Maya',
  birth: '2026-06-01',
  sex: 'girl' as const,
  dayStart: '07:00',
  nightStart: '19:00',
  wakeWindows: '',
  napLength: '',
  tummyGoal: '30',
  photo: '',
}

describe('multi-child profiles and filtering', () => {
  it('defaults to the primary child and migrates legacy events without childId', () => {
    const list = parseChildren(undefined, primary)
    expect(list).toHaveLength(1)
    expect(activeChildProfile(list, 'missing').id).toBe(DEFAULT_CHILD_ID)

    const events: BabyEvent[] = [
      { id: '1', kind: 'diaper', at: 1000, loggedBy: 'Dad', contents: 'wet' },
      { id: '2', kind: 'diaper', at: 2000, loggedBy: 'Dad', childId: 'leo', contents: 'dirty' },
    ]
    expect(eventsForChild(events, DEFAULT_CHILD_ID).map((e) => e.id)).toEqual(['1'])
    expect(eventsForChild(events, 'leo').map((e) => e.id)).toEqual(['2'])
  })

  it('adds, updates, and removes secondary children while protecting the primary child', () => {
    const added = addChildProfile([primary], { name: 'Leo', birth: '2024-09-15', sex: 'boy' })
    expect(added.map((c) => c.id)).toEqual(['default', 'leo'])

    const updated = updateChildProfile(added, 'leo', { tummyGoal: '45' })
    expect(activeChildProfile(updated, 'leo').tummyGoal).toBe('45')

    expect(removeChildProfile(updated, DEFAULT_CHILD_ID)).toHaveLength(2)
    expect(removeChildProfile(updated, 'leo').map((c) => c.id)).toEqual(['default'])
  })
})
