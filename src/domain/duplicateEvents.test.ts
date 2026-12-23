import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { findCoParentDuplicates, findDuplicate } from './duplicateEvents'

const feed = (id: string, at: number, loggedBy: string): BabyEvent => ({
  id,
  kind: 'feed',
  at,
  loggedBy,
  method: 'bottle',
  amountMl: 120,
})

describe('co-parent duplicate detection', () => {
  it('flags matching events logged by different caregivers within the window, newest first', () => {
    const events: BabyEvent[] = [
      feed('e1', 1_000_000, 'Mom'),
      feed('e2', 1_060_000, 'Dad'),
      { id: 'e3', kind: 'diaper', at: 2_000_000, loggedBy: 'Dad', contents: 'wet' },
      { id: 'e4', kind: 'diaper', at: 2_030_000, loggedBy: 'Mom', contents: 'wet' },
    ]
    const dups = findCoParentDuplicates(events, 120_000)
    expect(dups.map((d) => d.eventIds)).toEqual([
      ['e3', 'e4'],
      ['e1', 'e2'],
    ])
    expect(dups[0].message).toContain('Dad')
    expect(dups[0].message).toContain('Mom')
  })

  it('ignores entries by the same caregiver, different subjects, or outside the window', () => {
    const events: BabyEvent[] = [
      feed('e1', 1_000_000, 'Mom'),
      feed('e2', 1_030_000, 'Mom'),
      feed('e3', 1_200_000, 'Dad'),
      { id: 'e4', kind: 'activity', at: 2_000_000, loggedBy: 'Mom', type: 'tummy' },
      { id: 'e5', kind: 'activity', at: 2_010_000, loggedBy: 'Dad', type: 'bath' },
    ]
    expect(findCoParentDuplicates(events, 120_000)).toEqual([])
  })

  it('matches local draft against existing events in findDuplicate', () => {
    const existing = [feed('e1', 1_000_000, 'Mom')]
    expect(findDuplicate(existing, { kind: 'feed', at: 1_060_000, method: 'bottle', amountMl: 90 }, 120_000)?.id).toBe('e1')
    expect(findDuplicate(existing, { kind: 'feed', at: 1_200_000, method: 'bottle', amountMl: 90 }, 120_000)).toBeUndefined()
  })

  describe('number readings', () => {
    const reading = (id: string, loggedBy: string, value: number, unit?: string): BabyEvent => ({
      id, kind: 'track', at: 1_000_000, loggedBy, trackerId: 'temperature', label: 'Temperature', measure: 'number', value, unit,
    })
    const draft = (value: number, unit?: string) => ({ kind: 'track', at: 1_005_000, trackerId: 'temperature', label: 'Temperature', measure: 'number', value, unit }) as const

    it('refuses only the same value in the same unit', () => {
      const existing = [reading('n1', 'Dad', 100.4, '°F')]
      expect(findDuplicate(existing, draft(100.4, '°F'), 120_000)?.id).toBe('n1')
      expect(findDuplicate(existing, draft(98.6, '°F'), 120_000)).toBeUndefined()
      expect(findDuplicate(existing, draft(100.4, '°C'), 120_000)).toBeUndefined()
    })

    it('reads a missing unit and an empty one as the same', () => {
      expect(findDuplicate([reading('n1', 'Dad', 5)], draft(5, ''), 120_000)?.id).toBe('n1')
    })

    it('flags co-parents only for the same reading', () => {
      expect(findCoParentDuplicates([reading('n1', 'Dad', 100.4, '°F'), reading('n2', 'Mom', 100.4, '°F')], 120_000)).toHaveLength(1)
      expect(findCoParentDuplicates([reading('n1', 'Dad', 100.4, '°F'), reading('n2', 'Mom', 98.6, '°F')], 120_000)).toEqual([])
    })
  })

  it('never refuses two quick count track entries as duplicates, while still checking done/number', () => {
    const existing: BabyEvent[] = [
      { id: 't1', kind: 'track', at: 1_000_000, loggedBy: 'Dad', trackerId: 'books', label: 'Books', measure: 'count', value: 1 },
      { id: 't2', kind: 'track', at: 1_000_000, loggedBy: 'Dad', trackerId: 'vitd', label: 'Vitamin D', measure: 'done', value: 1 },
    ]
    expect(
      findDuplicate(existing, { kind: 'track', at: 1_005_000, trackerId: 'books', label: 'Books', measure: 'count', value: 1 }, 120_000),
    ).toBeUndefined()
    expect(
      findDuplicate(existing, { kind: 'track', at: 1_005_000, trackerId: 'vitd', label: 'Vitamin D', measure: 'done', value: 1 }, 120_000)?.id,
    ).toBe('t2')
  })
})
