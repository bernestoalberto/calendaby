import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SqliteEventStore } from './store'

describe('trackerStore (schema v24)', () => {
  it('seeds lookup tables and upgrades activity_types with tracker fields', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)

    expect(store.trackerIcons().length).toBeGreaterThanOrEqual(6)
    expect(store.trackerColors().length).toBeGreaterThanOrEqual(4)
    expect(store.measureTypes().map((m) => m.id)).toEqual(['minutes', 'count', 'number', 'done'])

    const trackers = await store.listTrackers()
    expect(trackers.find((t) => t.id === 'tummy')).toMatchObject({
      label: 'Tummy time',
      measure: 'minutes',
      state: 'active',
    })
  })

  it('creates, updates, pins, hides, and syncs tracker fields without overwriting dirty fields', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)

    const created = await store.createTracker({ label: 'Vitamin D', measure: 'done', icon: 'pill', color: 'sage' })
    expect(created).toMatchObject({ id: 'vitamin-d', label: 'Vitamin D', measure: 'done', icon: 'pill', color: 'sage', state: 'active' })

    const pending = await store.pendingTrackerChanges()
    expect(pending.some((c) => c.trackerId === 'vitamin-d' && c.field === 'label' && c.value === 'Vitamin D')).toBe(true)

    await store.markTrackerChangesSynced(pending)
    expect(await store.pendingTrackerChanges()).toEqual([])

    // Local dirty edit is preserved when remote sends a different value for the same field.
    await store.updateTrackerField('vitamin-d', 'label', 'Vit D Drops')
    await store.applyRemoteTrackerFields([
      { trackerId: 'vitamin-d', field: 'label', value: 'Remote Name' },
      { trackerId: 'vitamin-d', field: 'color', value: 'lilac' },
    ])
    const after = (await store.listTrackers()).find((t) => t.id === 'vitamin-d')
    expect(after?.label).toBe('Vit D Drops')
    expect(after?.color).toBe('lilac')
  })

  it('persists and syncs timer alertMin on custom trackers and activities', async () => {
    const db = new NodeSqlDriver()
    const store = await SqliteEventStore.open(db)

    const created = await store.createTracker({
      label: 'Play mat',
      measure: 'minutes',
      alertMin: 5,
      alertRepeat: true,
      alertVibrate: 'long',
      alertHaptic: 'custom',
      alertHapticPattern: '150, 80, 300',
      alertMessage: 'Check baby',
    })
    expect(created).toMatchObject({ alertMin: 5, alertRepeat: true, alertVibrate: 'long', alertHaptic: 'custom', alertHapticPattern: '150, 80, 300', alertMessage: 'Check baby' })

    await store.updateTrackerField('tummy', 'alertMin', '5')
    const tummy = (await store.listTrackers()).find((t) => t.id === 'tummy')
    expect(tummy?.alertMin).toBe(5)
    expect((await store.pendingTrackerChanges()).some((c) => c.trackerId === 'tummy' && c.field === 'alertMin' && c.value === '5')).toBe(true)
  })
})
