import { describe, expect, it } from 'vitest'
import { insightBody } from './insightBody'

describe('insightBody', () => {
  it('leads with the first sentence and lists the rest', () => {
    const body =
      'The 4-month checklist has 13 items, and none have been answered yet. Try the checklist together when you have a quiet moment; examples include cooing, turning toward your voice, and bringing hands to mouth.'
    expect(insightBody(body)).toEqual({
      lead: 'The 4-month checklist has 13 items, and none have been answered yet.',
      points: ['Try the checklist together when you have a quiet moment.', 'Examples: cooing, turning toward your voice, bringing hands to mouth.'],
    })
  })

  it('uses dash lines as written', () => {
    expect(insightBody('Naps moved earlier.\n- Wake windows are 90 min\n- Next nap ~1:30')).toEqual({
      lead: 'Naps moved earlier.',
      points: ['Wake windows are 90 min', 'Next nap ~1:30'],
    })
  })

  it('lists each reading on its own line', () => {
    const body =
      'Weight is 5.94 kg (7th percentile), length 63.5 cm (39th), and head circumference 38.1 cm (0th); there’s no earlier measurement here to compare. Consider reviewing the measurements and growth trend with your pediatrician.'
    expect(insightBody(body)).toEqual({
      lead: '',
      points: [
        'Weight is 5.94 kg (7th percentile).',
        'Length 63.5 cm (39th).',
        'Head circumference 38.1 cm (0th).',
        'There’s no earlier measurement here to compare.',
        'Consider reviewing the measurements and growth trend with your pediatrician.',
      ],
    })
  })

  it('keeps a one-sentence card as a lead only', () => {
    expect(insightBody('Weight is steady.')).toEqual({ lead: 'Weight is steady.', points: [] })
  })
})
