import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'
import type { TrackerSchedule } from './trackerSchedule.model'
import {
  DEFAULT_TRACKER_SCHEDULE_CONFIG,
  NO_TRACKER_SCHEDULE,
  parseTrackerSchedule,
  parseTrackerScheduleConfig,
  serialiseTrackerSchedule,
  setTrackerScheduleTrack,
} from './trackerSchedule'

const SINCE = 1_765_000_000_000
const LATER = SINCE + 86_400_000
const SYNC_VALUE_CAP = 200
const PREVIOUS_VERSION = 32

const daily: TrackerSchedule = { cadence: 'daily', weekdays: [], times: [480, 1230], track: true, since: SINCE }
const weekly: TrackerSchedule = { cadence: 'weekly', weekdays: [1, 3, 5], times: [540], track: false, since: 0 }

describe('tracker schedule string', () => {
  it('round-trips daily and weekly schedules', () => {
    expect(parseTrackerSchedule(serialiseTrackerSchedule(daily))).toEqual(daily)
    expect(parseTrackerSchedule(serialiseTrackerSchedule(weekly))).toEqual(weekly)
  })

  it('stays well under the sync value cap with the most times', () => {
    const full: TrackerSchedule = { cadence: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], times: [0, 1, 2, 3, 4, 5, 6, 1439], track: true, since: SINCE }
    expect(serialiseTrackerSchedule(full).length).toBeLessThan(SYNC_VALUE_CAP / 2)
  })

  it('reads the empty string as no schedule with Track off', () => {
    expect(parseTrackerSchedule('')).toEqual(NO_TRACKER_SCHEDULE)
    expect(NO_TRACKER_SCHEDULE.track).toBe(false)
  })

  it.each([
    'junk',
    'd;on;1765000000000;',
    'd;on;1765000000000;2400',
    'd;on;1765000000000;0800,0800',
    'd;maybe;1765000000000;0800',
    'd;on;-5;0800',
    'd;on;99999999999999;0800',
    'w;on;1765000000000;0800',
    'w7;on;1765000000000;0800',
    'w11;on;1765000000000;0800',
    'x;on;1765000000000;0800',
    'd;on;1765000000000;0800,0900,1000,1100,1200,1300,1400,1500,1600',
    'd;on;1765000000000;0800;extra',
  ])('reads %s as no schedule', (raw) => {
    expect(parseTrackerSchedule(raw)).toEqual(NO_TRACKER_SCHEDULE)
  })

  it('reads Track on without a Track-on moment as no schedule', () => {
    expect(parseTrackerSchedule('d;on;0;0800')).toEqual(NO_TRACKER_SCHEDULE)
    expect(parseTrackerSchedule('d;off;0;0800').cadence).toBe('daily')
  })

  it('parses back every schedule it serialises', () => {
    const cadences = [
      { cadence: 'daily', weekdays: [] },
      { cadence: 'weekly', weekdays: [0] },
      { cadence: 'weekly', weekdays: [2, 4, 6] },
    ] as const
    const timeSets = [[0], [1439], [5, 60, 720], [0, 180, 360, 540, 720, 900, 1080, 1439]]
    const tracks = [
      { track: true, since: SINCE },
      { track: false, since: 0 },
    ]
    for (const c of cadences)
      for (const times of timeSets)
        for (const t of tracks) {
          const schedule: TrackerSchedule = { ...c, weekdays: [...c.weekdays], times, ...t }
          expect(parseTrackerSchedule(serialiseTrackerSchedule(schedule))).toEqual(schedule)
        }
  })

  it.each([
    ['weekly with no days', { ...weekly, weekdays: [] }],
    ['unsorted times', { ...daily, times: [600, 480] }],
    ['duplicate times', { ...daily, times: [480, 480] }],
    ['a time past the day', { ...daily, times: [1440] }],
    ['a negative time', { ...daily, times: [-1] }],
    ['a fractional time', { ...daily, times: [480.5] }],
    ['too many times', { ...daily, times: [0, 1, 2, 3, 4, 5, 6, 7, 8] }],
    ['a bad weekday', { ...weekly, weekdays: [7] }],
    ['unsorted weekdays', { ...weekly, weekdays: [3, 1] }],
    ['Track on without since', { ...daily, since: 0 }],
  ])('refuses to serialise %s', (_name, schedule: TrackerSchedule) => {
    expect(() => serialiseTrackerSchedule(schedule)).toThrow(RangeError)
  })

  it('re-stamps since only when Track goes from off to on', () => {
    const off = { ...daily, track: false }
    expect(setTrackerScheduleTrack(off, true, LATER).since).toBe(LATER)
    expect(setTrackerScheduleTrack(daily, true, LATER).since).toBe(SINCE)
    expect(setTrackerScheduleTrack(daily, false, LATER)).toEqual({ ...daily, track: false })
  })
})

describe('tracker schedule config', () => {
  it('uses the defaults when nothing is stored or values are out of range', () => {
    expect(parseTrackerScheduleConfig(() => undefined)).toEqual(DEFAULT_TRACKER_SCHEDULE_CONFIG)
    expect(parseTrackerScheduleConfig(() => '9999')).toEqual(DEFAULT_TRACKER_SCHEDULE_CONFIG)
  })

  it('reads stored values within bounds', () => {
    const stored: Record<string, string> = { trackerScheduleGraceMin: '30', trackerScheduleLookbackDays: '2', trackerScheduleSkippedLedger: '500' }
    const config = parseTrackerScheduleConfig((key) => stored[key])
    expect(config.graceMin).toBe(30)
    expect(config.lookbackDays).toBe(2)
    expect(config.skippedLedgerSize).toBe(500)
  })

  it('keeps the skipped ledger size within 20 to 1000', () => {
    expect(DEFAULT_TRACKER_SCHEDULE_CONFIG.skippedLedgerSize).toBe(200)
    expect(parseTrackerScheduleConfig((key) => (key === 'trackerScheduleSkippedLedger' ? '19' : undefined)).skippedLedgerSize).toBe(200)
    expect(parseTrackerScheduleConfig((key) => (key === 'trackerScheduleSkippedLedger' ? '1000' : undefined)).skippedLedgerSize).toBe(1000)
  })

  it('is planted by seed trackerSchedule-v1 with the default values', async () => {
    const seed = SEEDS.find((s) => s.id === 'trackerSchedule-v1')
    expect(seed?.since).toBe(Infinity)
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    const rows = await db.query<{ key: string; value: string }>("SELECT key, value FROM settings WHERE key LIKE 'trackerSchedule%'")
    const stored = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    expect(parseTrackerScheduleConfig((key) => stored[key])).toEqual(DEFAULT_TRACKER_SCHEDULE_CONFIG)
    expect(rows).toHaveLength(Object.keys(DEFAULT_TRACKER_SCHEDULE_CONFIG).length)
  })
})

describe('migration 33', () => {
  it('adds the schedule column and a clean sync row for every existing tracker', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db)
    await db.exec("INSERT INTO activity_types (id, label, sort) VALUES ('vit-d', 'Vitamin D', 99)")
    await db.exec('ALTER TABLE activity_types DROP COLUMN schedule')
    await db.exec(`PRAGMA user_version = ${PREVIOUS_VERSION}`)

    await SqliteEventStore.open(db)
    const [tracker] = await db.query<{ schedule: string }>("SELECT schedule FROM activity_types WHERE id = 'vit-d'")
    expect(tracker.schedule).toBe('')
    const sync = await db.query<{ dirty: number }>("SELECT dirty FROM tracker_sync WHERE tracker_id = 'vit-d' AND field = 'schedule'")
    expect(sync).toEqual([{ dirty: 0 }])
  })
})
