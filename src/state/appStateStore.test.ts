import { describe, expect, it, vi } from 'vitest'
import { parseLogGap } from '../domain/logReminder'
import { parseSchedule } from '../domain/schedule'
import { buildScheduledAlerts } from './alerts'
import { canSync, createAppStateStore } from './appStateStore'

describe('AppStateStore', () => {
  it('notifies subscribers on change and ignores no-op updates', () => {
    const store = createAppStateStore('today')
    const listener = vi.fn()
    const unsubscribe = store.subscribe(listener)

    store.setTab('today')
    expect(listener).not.toHaveBeenCalled()

    store.setTab('profile')
    expect(store.getSnapshot().tab).toBe('profile')
    expect(listener).toHaveBeenCalledTimes(1)

    unsubscribe()
    store.setTab('log')
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('keeps stored slice references stable across unrelated updates', () => {
    const store = createAppStateStore('today')
    store.setToast({ text: 'Logged' })
    const toastBefore = store.getSnapshot().toast

    store.setTab('timeline')
    expect(store.getSnapshot().toast).toBe(toastBefore)
  })

  it('blocks sync immediately while data is being deleted', () => {
    const store = createAppStateStore('today')
    expect(canSync(store.getSnapshot(), true)).toBe(true)
    expect(canSync(store.getSnapshot(), false)).toBe(false)

    store.beginDelete()
    expect(canSync(store.getSnapshot(), true)).toBe(false)

    store.endDelete()
    expect(canSync(store.getSnapshot(), true)).toBe(true)
  })
})

describe('buildScheduledAlerts', () => {
  it('returns nothing when reminders are off or notification access is not granted', () => {
    const base = {
      reminders: false,
      notifAccess: 'granted' as const,
      baby: 'Maya',
      events: [],
      appointments: [],
      reminderList: [],
      at: new Date(2026, 11, 3, 12, 0).getTime(),
      schedule: parseSchedule({}),
      on: () => true,
      briefingTime: '18:00',
      tonight: undefined,
      logGapSetting: parseLogGap('off'),
    }
    expect(buildScheduledAlerts(base)).toEqual([])
    expect(buildScheduledAlerts({ ...base, reminders: true, notifAccess: 'denied' })).toEqual([])
    expect(buildScheduledAlerts({ ...base, reminders: true, notifAccess: 'granted' }).length).toBeGreaterThan(0)
  })
})
