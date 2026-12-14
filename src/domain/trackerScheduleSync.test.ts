import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SqliteEventStore } from './store'
import { type Call, syncOnce } from './sync'
import { TrackerFieldChange } from './trackerSync'

const VALID_SCHEDULE = 'w135;on;1765000000000;0800,1230'
const DAILY_SCHEDULE = 'd;off;0;0900'
const SCHEDULE_SYNC_ROW_SQL = "SELECT dirty FROM tracker_sync WHERE tracker_id = ? AND field = 'schedule'"
const NINE_TIMES = 'd;off;0;0100,0200,0300,0400,0500,0600,0700,0800,0900'
const OVER_LENGTH = `d;off;0;${'0800,'.repeat(50)}0900`

const change = (value: string) => ({ trackerId: 'tummy', field: 'schedule', value })

describe('schedule tracker field validator', () => {
  it('accepts the empty string and any schedule parseTrackerSchedule reads', () => {
    for (const v of ['', VALID_SCHEDULE, DAILY_SCHEDULE]) expect(TrackerFieldChange.safeParse(change(v)).success).toBe(true)
  })

  it('rejects junk, out-of-bounds and over-length values', () => {
    const invalid = ['junk', 'd;on;0;0800', 'd;on;1765000000000;2400', 'd;on;1765000000000;0800,0800', 'w;off;0;0800', ' ', NINE_TIMES, OVER_LENGTH]
    for (const v of invalid) expect(TrackerFieldChange.safeParse(change(v)).success).toBe(false)
  })
})

describe('schedule tracker sync', () => {
  it('syncs a schedule from phone A to phone B', async () => {
    const a = await SqliteEventStore.open(new NodeSqlDriver())
    const b = await SqliteEventStore.open(new NodeSqlDriver())
    await a.updateTrackerField('tummy', 'schedule', VALID_SCHEDULE)
    const pending = await a.pendingTrackerChanges()
    expect(pending).toContainEqual({ trackerId: 'tummy', field: 'schedule', value: VALID_SCHEDULE })

    expect(await b.applyRemoteTrackerFields(pending)).toBe(true)
    expect((await b.listTrackers()).find((t) => t.id === 'tummy')?.schedule).toBe(VALID_SCHEDULE)
  })

  it('does not fail the sync when an old server rejects the field, and keeps the change queued', async () => {
    const a = await SqliteEventStore.open(new NodeSqlDriver())
    await a.updateTrackerField('tummy', 'schedule', VALID_SCHEDULE)
    const call: Call = async (op) => {
      if (op === 'pushChanges') return { household: 'h1', stored: 0, removed: 0 }
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 1, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error('400 Invalid request')
    }

    const res = await syncOnce(a, call)
    expect(res.heldBack).toBeGreaterThan(0)
    expect((await a.pendingTrackerChanges()).some((c) => c.field === 'schedule')).toBe(true)
  })

  it('does not queue empty schedule rows when a household is joined', async () => {
    const a = await SqliteEventStore.open(new NodeSqlDriver())
    await a.resetSync('another-family')
    const pending = await a.pendingTrackerChanges()
    expect(pending.some((c) => c.field === 'schedule')).toBe(false)
    expect(pending.some((c) => c.field === 'label')).toBe(true)
  })

  it('still offers a schedule that holds a value when a household is joined', async () => {
    const a = await SqliteEventStore.open(new NodeSqlDriver())
    await a.updateTrackerField('tummy', 'schedule', VALID_SCHEDULE)
    await a.resetSync('another-family')
    expect(await a.pendingTrackerChanges()).toContainEqual({ trackerId: 'tummy', field: 'schedule', value: VALID_SCHEDULE, fill: true })
  })

  it('queues a local schedule edit on a tracker that arrived from another phone', async () => {
    const a = await SqliteEventStore.open(new NodeSqlDriver())
    await a.applyRemoteTrackerFields([{ trackerId: 'vitamin-d', field: 'label', value: 'Vitamin D' }])
    await a.updateTrackerField('vitamin-d', 'schedule', DAILY_SCHEDULE)
    expect(await a.pendingTrackerChanges()).toContainEqual({ trackerId: 'vitamin-d', field: 'schedule', value: DAILY_SCHEDULE })
  })

  it('ignores an unknown field from a newer server without losing the other fields', async () => {
    const b = await SqliteEventStore.open(new NodeSqlDriver())
    const changed = await b.applyRemoteTrackerFields([
      { trackerId: 'tummy', field: 'futureField' as never, value: 'x' },
      { trackerId: 'tummy', field: 'label', value: 'Belly time' },
    ])
    expect(changed).toBe(true)
    expect((await b.listTrackers()).find((t) => t.id === 'tummy')?.label).toBe('Belly time')
  })

  it('reads an empty schedule for an existing tracker and pushes nothing until edited', async () => {
    const a = await SqliteEventStore.open(new NodeSqlDriver())
    expect((await a.listTrackers()).find((t) => t.id === 'tummy')?.schedule).toBe('')
    expect((await a.pendingTrackerChanges()).some((c) => c.field === 'schedule')).toBe(false)
  })

  it('gives a new tracker a clean schedule sync row that turns dirty once a schedule is set', async () => {
    const db = new NodeSqlDriver()
    const a = await SqliteEventStore.open(db)
    await a.createTracker({ label: 'Vitamin D', measure: 'done' })
    expect(await db.query(SCHEDULE_SYNC_ROW_SQL, ['vitamin-d'])).toEqual([{ dirty: 0 }])
    expect((await a.pendingTrackerChanges()).some((c) => c.field === 'schedule')).toBe(false)
    expect((await a.pendingTrackerChanges()).some((c) => c.field === 'label')).toBe(true)

    await a.updateTrackerField('vitamin-d', 'schedule', DAILY_SCHEDULE)
    expect(await a.pendingTrackerChanges()).toContainEqual({ trackerId: 'vitamin-d', field: 'schedule', value: DAILY_SCHEDULE })
  })
})
