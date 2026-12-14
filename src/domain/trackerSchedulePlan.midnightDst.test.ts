import { afterAll, describe, expect, it } from 'vitest'
import type { TrackerDef } from './trackerStore.model'
import { enumerateTrackerOccurrences, scheduleWindow } from './trackerSchedulePlan'

// A zone whose spring-forward happens at 00:00 (Sao Paulo, 2018-11-04: 00:00 became 01:00), so local midnight does not exist.
const ZONE = 'America/Sao_Paulo'
const savedZone = process.env.TZ
process.env.TZ = ZONE
afterAll(() => {
  if (savedZone === undefined) delete process.env.TZ
  else process.env.TZ = savedZone
})

const LOOKBACK = { lookbackDays: 1 }
const NONE_SKIPPED: ReadonlySet<string> = new Set()
const SINCE = new Date(2018, 0, 1).getTime()
const DST_DAY = { y: 2018, mo: 11, d: 4 }
const MINUTES_PER_HOUR = 60

const tracker = (schedule: string): TrackerDef => ({
  id: 'w', label: 'w', measure: 'count', unit: '', icon: 'pill', color: 'sage', quick: [], goal: null, alertMin: null,
  alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '',
  state: 'active', pinned: false, sort: 0, schedule,
})

const explicit = (h: number, mi: number) => new Date(DST_DAY.y, DST_DAY.mo - 1, DST_DAY.d, h, mi).getTime()

describe('occurrences when local midnight does not exist', () => {
  it('really runs in a zone with no midnight on the change day', () => {
    expect(new Date(DST_DAY.y, DST_DAY.mo - 1, DST_DAY.d, 0, 30).getHours()).toBe(1)
  })

  it('places each time where an explicit local (y, m, d, h, m) construction would', () => {
    const win = scheduleWindow(explicit(12, 0), LOOKBACK)
    const out = enumerateTrackerOccurrences([tracker(`w0;on;${SINCE};0000,0030,0100,0800,2330`)], 'default', win, NONE_SKIPPED)
    const onDay = out.filter((o) => o.key.includes('2018-11-04'))
    // Sorted by time then nominal minute: 00:00 and 01:00 both resolve to 01:00 and stay separate occurrences.
    expect(onDay.map((o) => [o.minute, o.at])).toEqual([
      [0, explicit(0, 0)],
      [MINUTES_PER_HOUR, explicit(1, 0)],
      [30, explicit(0, 30)],
      [8 * MINUTES_PER_HOUR, explicit(8, 0)],
      [23 * MINUTES_PER_HOUR + 30, explicit(23, 30)],
    ])
  })
})
