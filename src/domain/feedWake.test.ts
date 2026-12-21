import { describe, expect, it } from 'vitest'
import type { DraftEvent } from './events'
import { wakeForFeed } from './feedWake'
import { DEFAULT_SCHEDULE } from './schedule'

const at = (h: number, m = 0) => new Date(2026, 11, 21, h, m).getTime()
const bottle = (when: number): DraftEvent => ({ kind: 'feed', at: when, method: 'bottle', amountMl: 120 })
const nursing = (when: number): DraftEvent => ({ kind: 'feed', at: when, method: 'breast', leftMin: 8 })
const ASLEEP_SINCE = at(13)
const NOW = at(14)
const ask = (drafts: DraftEvent[], over: Partial<Parameters<typeof wakeForFeed>[0]> = {}) =>
  wakeForFeed({ drafts, asleepSince: ASLEEP_SINCE, now: NOW, schedule: DEFAULT_SCHEDULE, ...over })

describe('wakeForFeed', () => {
  it('ends the sleep at the start of a bottle or nursing feed given in the day', () => {
    expect(ask([bottle(at(13, 40))])).toEqual([{ kind: 'sleep', at: at(13, 40), phase: 'end' }])
    expect(ask([nursing(at(13, 30))])).toEqual([{ kind: 'sleep', at: at(13, 30), phase: 'end' }])
  })

  it('leaves a dream feed at night alone', () => {
    const night = at(2)
    expect(ask([bottle(night)], { asleepSince: at(0, 30), now: at(3) })).toEqual([])
  })

  it('does nothing when the baby is awake, for solids, or for a feed before the sleep began or in the future', () => {
    expect(ask([bottle(at(13, 40))], { asleepSince: undefined })).toEqual([])
    expect(ask([{ kind: 'feed', at: at(13, 40), method: 'solids', note: 'pear' }])).toEqual([])
    expect(ask([bottle(at(12, 50))])).toEqual([])
    expect(ask([bottle(at(15))])).toEqual([])
    expect(ask([{ kind: 'diaper', at: at(13, 40), contents: 'wet' }])).toEqual([])
  })

  it('wakes once when several feeds are saved together, at the earliest one, and not twice if a wake is already in the batch', () => {
    expect(ask([bottle(at(13, 50)), nursing(at(13, 20))])).toEqual([{ kind: 'sleep', at: at(13, 20), phase: 'end' }])
    expect(ask([bottle(at(13, 40)), { kind: 'sleep', at: at(13, 45), phase: 'end' }])).toEqual([])
  })
})
