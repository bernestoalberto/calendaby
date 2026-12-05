import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { predictLogDefaults } from './logDefaults'

const AT = 1_700_000_000_000
const bottle = (i: number, milk: 'breastmilk' | 'formula', amountMl?: number): BabyEvent => ({
  id: `b${i}`,
  kind: 'feed',
  method: 'bottle',
  milk,
  amountMl,
  at: AT + i * 3_600_000,
  loggedBy: 'Dad',
})

describe('predictLogDefaults', () => {
  const base = {
    unit: 'oz' as const,
    defaultMed: 'vitamin d',
    defaultActivity: 'tummy',
    activityIds: new Set(['tummy', 'bath']),
  }

  it('falls back to provided defaults when there is no history', () => {
    expect(predictLogDefaults({ ...base, events: [] })).toEqual({
      milk: 'breastmilk',
      amount: null,
      med: 'vitamin d',
      dose: '',
      activity: 'tummy',
      minutes: '',
      pumpAmount: '',
      pumpSide: null,
      pumpMinutes: '',
    })
  })

  it('predicts the most recent milk type and typical bottle amount in the active unit', () => {
    const events: BabyEvent[] = [
      bottle(1, 'breastmilk', 118),
      bottle(2, 'formula', 118),
      bottle(3, 'formula', 60),
      bottle(4, 'formula', 118),
    ]
    const oz = predictLogDefaults({ ...base, events, unit: 'oz' })
    expect(oz.milk).toBe('formula')
    expect(oz.amount).toBe(4)

    const ml = predictLogDefaults({ ...base, events, unit: 'ml' })
    expect(ml.amount).toBe(118)
  })

  it('breaks typical-amount ties in favor of the most recent entry', () => {
    const events: BabyEvent[] = [bottle(1, 'formula', 90), bottle(2, 'formula', 120)]
    expect(predictLogDefaults({ ...base, events, unit: 'ml' }).amount).toBe(120)
  })

  it('predicts recent medicine, activity and pump preferences', () => {
    const events: BabyEvent[] = [
      { id: 'm1', kind: 'med', name: 'tylenol', doseMl: 2.5, at: AT + 1000, loggedBy: 'Mom' },
      { id: 'm2', kind: 'med', name: 'tylenol', doseMl: 2.5, at: AT + 2000, loggedBy: 'Mom' },
      { id: 'a1', kind: 'activity', type: 'bath', durationMin: 15, at: AT + 3000, loggedBy: 'Dad' },
      { id: 'a2', kind: 'activity', type: 'removed', durationMin: 99, at: AT + 4000, loggedBy: 'Dad' },
      { id: 'p1', kind: 'pump', amountMl: 118, side: 'left', durationMin: 20, at: AT + 5000, loggedBy: 'Mom' },
      { id: 'p2', kind: 'pump', amountMl: 118, side: 'both', durationMin: 15, at: AT + 6000, loggedBy: 'Mom' },
    ]
    const res = predictLogDefaults({ ...base, events, unit: 'oz' })
    expect(res).toMatchObject({
      med: 'tylenol',
      dose: '2.5',
      // 'removed' is not in activityIds, so it falls back to 'bath'
      activity: 'bath',
      minutes: '15',
      pumpAmount: '4',
      pumpSide: 'both',
      pumpMinutes: '15',
    })
  })
})
