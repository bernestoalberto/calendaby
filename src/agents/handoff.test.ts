import { describe, expect, it } from 'vitest'
import type { BabyEvent, DraftEvent } from '../domain/events'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { buildHandoff, handoffText } from './handoff'

const now = new Date(2026, 9, 22, 18, 0)
const ago = (min: number) => now.getTime() - min * 60_000
let n = 0
const ev = (e: DraftEvent): BabyEvent => ({ ...e, id: `e${n++}`, loggedBy: 'mom' })

describe('buildHandoff', () => {
  it('summarises sleep, feeds, diapers and meds for the incoming caregiver', () => {
    const events = [
      ev({ kind: 'feed', at: ago(240), method: 'bottle', amountMl: 90 }),
      ev({ kind: 'med', at: ago(200), name: 'vitamin d' }),
      ev({ kind: 'feed', at: ago(95), method: 'bottle', amountMl: 120, note: 'spat up a little' }),
      ev({ kind: 'diaper', at: ago(80), contents: 'wet' }),
      ev({ kind: 'sleep', at: ago(45), phase: 'start' }),
    ]
    const brief = buildHandoff(events, now)
    expect(brief.headline).toBe('Asleep for 45 min')
    expect(handoffText(brief)).toBe(
      [
        'Asleep for 45 min',
        '- Last feed 1 h 35 min ago (120 ml bottle)',
        '- 2 feeds in the last 8 h, 210 ml total',
        '- Last diaper 1 h 20 min ago (wet)',
        '- Gave vitamin d 3 h 20 min ago',
        '- Note: spat up a little',
      ].join('\n'),
    )
  })

  it('adds tummy time and pumping from the last 24 hours', () => {
    const events = [
      ev({ kind: 'activity', at: ago(300), type: 'tummy', durationMin: 5 }),
      ev({ kind: 'activity', at: ago(100), type: 'tummy', durationMin: 3 }),
      ev({ kind: 'activity', at: ago(90), type: 'bath' }),
      ev({ kind: 'pump', at: ago(60), amountMl: 100 }),
    ]
    expect(buildHandoff(events, now).lines).toEqual([
      'No feed logged yet',
      'Tummy time 8 min today',
      'Last pump 1 h ago (100 ml)',
    ])
  })

  it('handles an empty log', () => {
    expect(buildHandoff([], now)).toEqual({ headline: 'No sleep logged yet', lines: ['No feed logged yet'] })
  })
})

describe('a day counted from 7 AM', () => {
  it('counts tummy time since 7 AM, not since midnight', () => {
    const day = (h: number, m = 0) => new Date(2026, 9, 22, h, m).getTime()
    const tummy = (id: string, at: number, min: number) => ({ id, kind: 'activity' as const, type: 'tummy', durationMin: min, at, loggedBy: 'dad' })
    const events = [tummy('a', day(6), 10), tummy('b', day(8), 5)]
    const schedule = { ...DEFAULT_SCHEDULE, countFromMin: 7 * 60 }
    expect(handoffText(buildHandoff(events, new Date(day(10)), 8, schedule))).toContain('Tummy time 5 min today')
    expect(handoffText(buildHandoff(events, new Date(day(10)), 8))).toContain('Tummy time 15 min today')
  })
})
