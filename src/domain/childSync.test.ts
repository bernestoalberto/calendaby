import { describe, expect, it } from 'vitest'
import { planChildChanges } from './childSync'
import type { ChildFieldRow } from './childSync.model'

function activeRows(count: number): ChildFieldRow[] {
  return Array.from({ length: count }, (_, i) => ({ childId: `kid-${i}`, field: 'name' as const, value: `Kid ${i}` }))
}

describe('planChildChanges', () => {
  it('applies hides before adds so a batch that swaps one baby for another fits under the cap', () => {
    const plan = planChildChanges(activeRows(9), [
      { childId: 'new-baby', field: 'name', value: 'New' },
      { childId: 'kid-0', field: 'state', value: 'hidden' },
    ])
    expect(plan.accepted.some((c) => c.childId === 'new-baby')).toBe(true)
    expect(plan.clearPhotos).toEqual(['kid-0'])
  })

  it('refuses a new baby once 30 ids are stored, hidden ones included', () => {
    const stored = [
      ...activeRows(30),
      ...Array.from({ length: 30 }, (_, i) => ({ childId: `kid-${i}`, field: 'state' as const, value: 'hidden' })),
    ]
    const plan = planChildChanges(stored, [{ childId: 'one-more', field: 'name', value: 'One more' }])
    expect(plan.accepted).toEqual([])
  })
})
