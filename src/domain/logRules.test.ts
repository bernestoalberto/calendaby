import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { checkLogRule } from '@calendaby/domain/logRules'

const NOW = new Date(2026, 11, 5, 14, 0).getTime()
const MIN = 60_000

const sleepStart = (at: number): BabyEvent => ({ id: 's1', kind: 'sleep', at, loggedBy: 'Dad', phase: 'start' })
const sleepEnd = (at: number): BabyEvent => ({ id: 's2', kind: 'sleep', at, loggedBy: 'Dad', phase: 'end' })

describe('checkLogRule', () => {
  it('blocks logging care events in the future', () => {
    const res = checkLogRule({ kind: 'activity', at: NOW + 10 * MIN, type: 'tummy', durationMin: 5 }, [], NOW)
    expect(res).toMatchObject({ severity: 'error', message: 'That time is in the future.' })
  })

  it('blocks starting sleep while already asleep and ending sleep while awake', () => {
    const asleepEvents = [sleepStart(NOW - 30 * MIN)]
    expect(checkLogRule({ kind: 'sleep', at: NOW, phase: 'start' }, asleepEvents, NOW)).toMatchObject({
      severity: 'error',
      action: 'wake',
    })
    expect(checkLogRule({ kind: 'sleep', at: NOW, phase: 'end' }, [], NOW)).toMatchObject({
      severity: 'error',
      action: 'sleep',
    })
  })

  it('blocks active play and solids while asleep, and during a past sleep', () => {
    const asleepEvents = [sleepStart(NOW - 30 * MIN)]
    expect(checkLogRule({ kind: 'activity', at: NOW, type: 'tummy', durationMin: 5 }, asleepEvents, NOW)).toMatchObject({
      severity: 'error',
      action: 'wake',
    })
    expect(checkLogRule({ kind: 'feed', at: NOW, method: 'solids' }, asleepEvents, NOW)).toMatchObject({
      severity: 'error',
      action: 'wake',
    })

    const pastSleep = [sleepStart(NOW - 120 * MIN), sleepEnd(NOW - 60 * MIN)]
    expect(checkLogRule({ kind: 'activity', at: NOW - 90 * MIN, type: 'bath', durationMin: 10 }, pastSleep, NOW)).toMatchObject({
      severity: 'error',
    })
    // Before the sleep started is allowed.
    expect(checkLogRule({ kind: 'activity', at: NOW - 150 * MIN, type: 'bath', durationMin: 10 }, pastSleep, NOW)).toBeUndefined()
  })

  it('allows dreamfeeds, diapers, and meds while asleep with an informational note', () => {
    const asleepEvents = [sleepStart(NOW - 30 * MIN)]
    expect(checkLogRule({ kind: 'feed', at: NOW, method: 'bottle', amountMl: 90 }, asleepEvents, NOW)).toMatchObject({
      severity: 'info',
      action: 'wake',
    })
    expect(checkLogRule({ kind: 'diaper', at: NOW, contents: 'wet' }, asleepEvents, NOW)).toMatchObject({
      severity: 'info',
      action: 'wake',
    })
  })
})

describe('a wake logged after the automatic one', () => {
  const at = (hh: number, mm = 0) => new Date(2026, 11, 11, hh, mm).getTime()
  const night: BabyEvent[] = [
    { id: 'a', kind: 'sleep', phase: 'start', at: at(1), loggedBy: 'Dad' },
    { id: 'auto-night-end-default-x', kind: 'sleep', phase: 'end', at: at(7), note: 'Automatic night sleep', loggedBy: 'Auto' },
  ]
  const wake = (when: number) => checkLogRule({ kind: 'sleep', phase: 'end', at: when }, night, at(12))

  it('is allowed, earlier or a few hours later', () => {
    expect(wake(at(6, 30))).toBeUndefined()
    expect(wake(at(8, 10))).toBeUndefined()
  })

  it('is still refused hours later, or before the sleep began', () => {
    expect(wake(at(11, 30))?.severity).toBe('error')
    expect(wake(at(0, 30))?.severity).toBe('error')
  })
})
