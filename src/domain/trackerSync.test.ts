import { describe, expect, it } from 'vitest'
import { TrackerFieldChange } from './trackerSync'

describe('TrackerFieldChange', () => {
  it('accepts valid values for all nine tracker fields', () => {
    const valid = [
      { trackerId: 'tummy', field: 'label', value: 'Tummy Time' },
      { trackerId: 'tummy', field: 'measure', value: 'minutes' },
      { trackerId: 'temp', field: 'measure', value: 'number' },
      { trackerId: 'temp', field: 'unit', value: '°F' },
      { trackerId: 'tummy', field: 'icon', value: 'face' },
      { trackerId: 'tummy', field: 'color', value: '#7c5cbf' },
      { trackerId: 'tummy', field: 'quick', value: '[3,5,10]' },
      { trackerId: 'tummy', field: 'goal', value: '30' },
      { trackerId: 'tummy', field: 'state', value: 'active' },
      { trackerId: 'tummy', field: 'sort', value: '10' },
    ]
    for (const c of valid) expect(TrackerFieldChange.safeParse(c).success).toBe(true)
  })

  it('rejects bad tracker ids, unknown fields, and invalid field values', () => {
    const invalid = [
      { trackerId: 'Bad Id', field: 'label', value: 'X' },
      { trackerId: 'tummy', field: 'unknown', value: 'X' },
      { trackerId: 'tummy', field: 'label', value: '   ' },
      { trackerId: 'tummy', field: 'measure', value: 'liters' },
      { trackerId: 'tummy', field: 'quick', value: 'not-json' },
      { trackerId: 'tummy', field: 'quick', value: '[1,2,3,4,5,6,7,8,9]' },
      { trackerId: 'tummy', field: 'goal', value: '-5' },
      { trackerId: 'tummy', field: 'state', value: 'deleted' },
      { trackerId: 'tummy', field: 'sort', value: '1.5' },
    ]
    for (const c of invalid) expect(TrackerFieldChange.safeParse(c).success).toBe(false)
  })
})
