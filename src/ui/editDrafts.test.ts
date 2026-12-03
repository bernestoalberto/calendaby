import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { editDrafts, editForm } from './editDrafts'

const NOW = 2_000_000_000
const ev = (e: Record<string, unknown>) => ({ id: 'a', at: 1000, loggedBy: 'dad', ...e }) as BabyEvent

/** Opening an entry and saving it untouched must write back what was there. */
function roundTrip(e: BabyEvent, unit: 'oz' | 'ml' = 'ml') {
  const { id: _id, loggedBy: _by, ...draft } = e
  expect(editDrafts([e], [e.at], editForm(e, unit), unit, NOW)).toEqual([{ id: 'a', draft }])
}

describe('editDrafts', () => {
  it('keeps every kind as it was when nothing is changed', () => {
    roundTrip(ev({ kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 120 }))
    roundTrip(ev({ kind: 'feed', method: 'breast', side: 'both', leftMin: 5, rightMin: 6 }))
    roundTrip(ev({ kind: 'diaper', contents: 'dirty', note: 'rash' }))
    roundTrip(ev({ kind: 'med', name: 'tylenol', doseMl: 2.5 }))
    roundTrip(ev({ kind: 'activity', type: 'tummy', durationMin: 5 }))
    roundTrip(ev({ kind: 'pump', amountMl: 90, side: 'left', durationMin: 15 }))
    roundTrip(ev({ kind: 'measure', weightG: 6200, lengthMm: 620 }))
    roundTrip(ev({ kind: 'vaccine', vaccineId: 'mmr', label: 'MMR', dose: 1, place: 'clinic', lot: 'A1' }))
    roundTrip(ev({ kind: 'note', note: 'fussy' }))
  })

  it('drops the amount from solids and the sides from a bottle', () => {
    const e = ev({ kind: 'feed', method: 'breast', side: 'left', leftMin: 5 })
    const edits = editDrafts([e], [e.at], { ...editForm(e, 'ml'), method: 'solids', amount: '30' }, 'ml', NOW)
    expect(edits).toEqual([{ id: 'a', draft: { kind: 'feed', at: 1000, method: 'solids' } }])
  })

  it('says why it cannot save', () => {
    const e = ev({ kind: 'diaper', contents: 'wet' })
    expect(editDrafts([e], [undefined], editForm(e, 'ml'), 'ml', NOW)).toBe('Enter a valid time')
    const med = ev({ kind: 'med', name: 'tylenol' })
    expect(typeof editDrafts([med], [med.at], { ...editForm(med, 'ml'), name: ' ' }, 'ml', NOW)).toBe('string')
  })

  it('refuses a wake-up at or before its sleep', () => {
    const pair = [ev({ kind: 'sleep', phase: 'start' }), ev({ id: 'b', at: 5000, kind: 'sleep', phase: 'end' })]
    const form = editForm(pair[0], 'ml')
    expect(editDrafts(pair, [5000, 5000], form, 'ml', NOW)).toBe('The wake-up has to be after falling asleep')
    expect(editDrafts(pair, [1000, 5000], form, 'ml', NOW)).toHaveLength(2)
  })
})
