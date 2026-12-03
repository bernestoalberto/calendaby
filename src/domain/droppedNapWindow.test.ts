import { describe, expect, it } from 'vitest'
import { napOutlook } from './analytics'
import type { BabyEvent, DraftEvent } from './events'
import { DEFAULT_SCHEDULE, type Schedule } from './schedule'

const at = (h: number, m = 0) => new Date(2026, 9, 22, h, m).getTime()
let n = 0
const ev = (e: DraftEvent): BabyEvent => ({ ...e, id: `d${n++}`, loggedBy: 'dad' })
const sleep = (a: number, b: number) => [ev({ kind: 'sleep', at: a, phase: 'start' }), ev({ kind: 'sleep', at: b, phase: 'end' })]
const windows = (wakeWindows: Schedule['wakeWindows']): Schedule => ({ ...DEFAULT_SCHEDULE, wakeWindows })
const droppedNapWindow = (events: BabyEvent[], now: number, schedule: Schedule) => napOutlook(events, now, schedule).napDropped

describe('droppedNapWindow', () => {
  it('is true when the set window would ring in the night', () => {
    expect(droppedNapWindow(sleep(at(0), at(2)), at(2, 5), windows([90, null, null, null]))).toBe(true)
    expect(droppedNapWindow(sleep(at(0), at(6, 10)), at(6, 15), windows([30, null, null, null]))).toBe(true)
    expect(droppedNapWindow(sleep(at(17), at(18)), at(18, 5), windows([null, null, null, 600]))).toBe(true)
  })

  it('is false without a set window, with a normal forecast, and while asleep', () => {
    expect(droppedNapWindow(sleep(at(0), at(2)), at(2, 5), DEFAULT_SCHEDULE)).toBe(false)
    expect(droppedNapWindow(sleep(at(7), at(8)), at(8, 5), windows([90, null, null, null]))).toBe(false)
    const asleep = [...sleep(at(0), at(2)), ev({ kind: 'sleep', at: at(3), phase: 'start' })]
    expect(droppedNapWindow(asleep, at(3, 5), windows([90, null, null, null]))).toBe(false)
  })
})
