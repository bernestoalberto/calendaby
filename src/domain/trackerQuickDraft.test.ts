import { describe, expect, it } from 'vitest'
import type { TrackerDef } from './trackerStore.model'
import { defaultQuickDraft, quickChips, trackerDraft } from './trackerQuickDraft'

const AT = 1_765_000_000_000

const tracker = (measure: TrackerDef['measure'], quick: number[] = [], unit = ''): TrackerDef => ({
  id: 'vitd', label: 'Vitamin D', measure, unit, icon: 'pill', color: 'sage', quick, goal: null, alertMin: null,
  alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '',
  state: 'active', pinned: false, sort: 0, schedule: '',
})

describe('quickChips', () => {
  it('uses the tracker chips, else the measure defaults', () => {
    expect(quickChips(tracker('count', [2, 5]))).toEqual([2, 5])
    expect(quickChips(tracker('minutes'))).toEqual([5, 10, 15])
    expect(quickChips(tracker('count'))).toEqual([1])
    expect(quickChips(tracker('done'))).toEqual([])
    expect(quickChips(tracker('number'))).toEqual([])
  })
})

describe('trackerDraft', () => {
  it('logs minutes trackers as an activity with the tracker id as type', () => {
    expect(trackerDraft(tracker('minutes'), 10, AT)).toEqual({ kind: 'activity', at: AT, type: 'vitd', durationMin: 10 })
  })

  it('logs other trackers as a track entry, leaving out an empty unit', () => {
    expect(trackerDraft(tracker('count', [], 'drops'), 2, AT)).toEqual({
      kind: 'track', at: AT, trackerId: 'vitd', label: 'Vitamin D', measure: 'count', value: 2, unit: 'drops',
    })
    expect(trackerDraft(tracker('done'), 1, AT)).toMatchObject({ kind: 'track', measure: 'done', value: 1, unit: undefined })
  })
})

describe('defaultQuickDraft', () => {
  it('logs a done tracker with value 1 at the given time', () => {
    expect(defaultQuickDraft(tracker('done'), AT)).toMatchObject({ kind: 'track', at: AT, measure: 'done', value: 1 })
  })

  it('logs a count tracker with its first chip, else 1', () => {
    expect(defaultQuickDraft(tracker('count', [2, 5]), AT)).toMatchObject({ value: 2 })
    expect(defaultQuickDraft(tracker('count'), AT)).toMatchObject({ value: 1 })
  })

  it('has no default for minutes or number trackers: they need the sheet', () => {
    expect(defaultQuickDraft(tracker('minutes', [5]), AT)).toBeUndefined()
    expect(defaultQuickDraft(tracker('number', [3]), AT)).toBeUndefined()
  })
})
