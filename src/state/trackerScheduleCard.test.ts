import { describe, expect, it } from 'vitest'
import type { ClassifiedOccurrence, OccurrenceStatus } from '../domain/trackerSchedulePlan.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import { DUE_CARD_MISSED_CAP, dueCardRows, MISSED_MORE_TEXT } from './trackerScheduleCard'

const HOUR = 3_600_000
const DAY0 = 1_765_000_000_000

const tracker = (id: string, measure: TrackerDef['measure'] = 'done', state: TrackerDef['state'] = 'active'): TrackerDef => ({
  id, label: id === 'vit' ? 'Vitamin D' : id, measure, unit: '', icon: 'pill', color: 'sage', quick: [], goal: null, alertMin: null,
  alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '',
  state, pinned: false, sort: 0, schedule: '',
})

const occ = (trackerId: string, hour: number, status: OccurrenceStatus): ClassifiedOccurrence => ({
  key: `${trackerId}:default:${hour}`, trackerId, childId: 'default', at: DAY0 + hour * HOUR, minute: (hour % 24) * 60 + 5, skipped: status === 'skipped', status,
})

const TRACKERS = [tracker('vit'), tracker('tummy', 'minutes'), tracker('iron', 'count')]

describe('dueCardRows', () => {
  it('shows missed newest first, then due, then only the earliest upcoming, labelled with tracker and clock', () => {
    const view = dueCardRows(
      [occ('vit', 1, 'missed'), occ('iron', 3, 'missed'), occ('vit', 5, 'due'), occ('vit', 8, 'upcoming'), occ('iron', 7, 'upcoming'), occ('vit', 2, 'done'), occ('vit', 4, 'skipped')],
      TRACKERS,
    )
    expect(view.rows.map((r) => `${r.kind} ${r.label}`)).toEqual(['missed iron 03:05', 'missed Vitamin D 01:05', 'due Vitamin D 05:05', 'next iron 07:05'])
    expect(view.moreMissed).toBe(0)
    expect(view.rows[0]).toMatchObject({ key: 'iron:default:3', trackerId: 'iron', at: DAY0 + 3 * HOUR, clock: '03:05', status: 'missed' })
  })

  it('caps missed rows and counts the rest', () => {
    const missed = Array.from({ length: 7 }, (_, i) => occ('vit', i, 'missed'))
    const view = dueCardRows(missed, TRACKERS)
    expect(view.rows).toHaveLength(DUE_CARD_MISSED_CAP)
    expect(view.rows[0].at).toBe(DAY0 + 6 * HOUR)
    expect(view.moreMissed).toBe(2)
  })

  it('needs the sheet for missed rows and for trackers without a default amount', () => {
    const view = dueCardRows([occ('vit', 1, 'missed'), occ('vit', 5, 'due'), occ('tummy', 6, 'due'), occ('iron', 7, 'due')], TRACKERS)
    expect(view.rows.map((r) => `${r.trackerId}:${r.needsSheet}`)).toEqual(['vit:true', 'vit:false', 'tummy:true', 'iron:false'])
  })

  it('drops rows whose tracker is gone or hidden, and gives nothing for empty input', () => {
    expect(dueCardRows([occ('gone', 1, 'due'), occ('hid', 2, 'due')], [tracker('hid', 'done', 'hidden')]).rows).toEqual([])
    expect(dueCardRows([], TRACKERS)).toEqual({ rows: [], moreMissed: 0 })
  })
})

describe('MISSED_MORE_TEXT', () => {
  it('says how many missed times are not shown', () => {
    expect(MISSED_MORE_TEXT(1)).toBe('1 more missed')
    expect(MISSED_MORE_TEXT(2)).toBe('2 more missed')
  })
})
