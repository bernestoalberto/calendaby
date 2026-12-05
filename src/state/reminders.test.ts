import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Reminder, ReminderWriter } from '../domain/reminders.model'
import { REMINDER_SLOTS, reminderIds } from '../domain/reminders'
import { createAppStateStore } from './appStateStore'
import type { ReminderActionsDeps } from './reminders.model'
import { createReminderActions, REMINDER_CANCEL_FAILED, REMINDERS_NOT_LOADED, REMINDER_DELETE_FAILED, REMINDER_INVALID, REMINDER_LIMIT_REACHED, REMINDER_NOT_FOUND, REMINDER_SAVE_FAILED } from './reminders'

const NOW = new Date(2026, 11, 4, 12, 0).getTime()
const LIMIT = REMINDER_SLOTS
const vitamin: Reminder = { slot: 0, text: 'Vitamin D', time: '09:00', repeat: { kind: 'daily' }, enabled: true }
const firedOnce: Reminder = { slot: 1, text: 'Call GP', time: '08:00', repeat: { kind: 'once', date: '2026-12-04' }, enabled: true }

function setup(list: readonly Reminder[] = [], writer: Partial<ReminderWriter> = {}) {
  const state = createAppStateStore()
  state.setReminderList(list)
  const order: string[] = []
  const store: ReminderWriter = {
    saveReminder: vi.fn(() => Promise.resolve()),
    deleteReminder: vi.fn(() => Promise.resolve()),
    occupiedReminderSlots: vi.fn(() => Promise.resolve(list.map((r) => r.slot))),
    ...writer,
  }
  const cancelReminderIds = vi.fn((ids: readonly number[]) => {
    order.push(`cancel:${ids.join(',')}`)
    return Promise.resolve()
  })
  const setReminderList = state.setReminderList
  const deps: ReminderActionsDeps = {
    state: { getSnapshot: state.getSnapshot, setToast: state.setToast, setReminderList: (l) => { order.push('state'); setReminderList(l) } },
    store,
    cancelReminderIds,
    now: () => NOW,
  }
  return { state, store, cancelReminderIds, order, actions: createReminderActions(deps) }
}

afterEach(() => vi.restoreAllMocks())

describe('createReminderActions.save', () => {
  it('adds a new reminder to the first free slot, persists it, then updates the list', async () => {
    const { actions, store, state, cancelReminderIds } = setup([vitamin])
    const { slot: _slot, ...draft } = { ...vitamin, text: 'Pump' }
    const result = await actions.save(draft)
    const added = { ...vitamin, slot: 1, text: 'Pump' }
    expect(result).toEqual({ ok: true, reminder: added })
    expect(store.saveReminder).toHaveBeenCalledWith(added)
    expect(state.getSnapshot().reminderList).toEqual([vitamin, added])
    expect(cancelReminderIds).not.toHaveBeenCalled()
  })

  it('on edit cancels the old ids before the state update that re-syncs', async () => {
    const weekly: Reminder = { ...vitamin, repeat: { kind: 'weekdays', days: [2, 4] } }
    const { actions, order, state } = setup([weekly])
    const edited = { ...vitamin, text: 'Vitamin D drops' }
    expect(await actions.save(edited)).toEqual({ ok: true, reminder: edited })
    expect(order).toEqual([`cancel:${reminderIds(weekly).join(',')}`, 'state'])
    expect(state.getSnapshot().reminderList).toEqual([edited])
  })

  it('on disable cancels the old ids too', async () => {
    const { actions, cancelReminderIds } = setup([vitamin])
    await actions.save({ ...vitamin, enabled: false })
    expect(cancelReminderIds).toHaveBeenCalledWith(reminderIds(vitamin))
  })

  it('rejects a one-off in the past with the reason and changes nothing', async () => {
    const { actions, store, state } = setup([firedOnce])
    const result = await actions.save(firedOnce)
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.reason).toMatch(/already passed/)
    expect(store.saveReminder).not.toHaveBeenCalled()
    expect(state.getSnapshot().reminderList).toEqual([firedOnce])
  })

  it('lets a fired one-off be switched off', async () => {
    const { actions, cancelReminderIds } = setup([firedOnce])
    const off = { ...firedOnce, enabled: false }
    expect(await actions.save(off)).toEqual({ ok: true, reminder: off })
    expect(cancelReminderIds).toHaveBeenCalledWith(reminderIds(firedOnce))
  })

  it('rejects a reminder that fails the schema', async () => {
    const { actions, store } = setup()
    expect(await actions.save({ ...vitamin, text: '  ' })).toEqual({ ok: false, reason: REMINDER_INVALID })
    expect(store.saveReminder).not.toHaveBeenCalled()
  })

  it('gives a clear reason when all slots are taken', async () => {
    const full = Array.from({ length: LIMIT }, (_, slot) => ({ ...vitamin, slot }))
    const { actions, store } = setup(full)
    const { slot: _slot, ...draft } = vitamin
    expect(await actions.save(draft)).toEqual({ ok: false, reason: REMINDER_LIMIT_REACHED })
    expect(store.saveReminder).not.toHaveBeenCalled()
  })

  it('leaves state and alerts unchanged and returns the reason when the write fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { actions, state, cancelReminderIds } = setup([vitamin], { saveReminder: () => Promise.reject(new Error('disk full')) })
    expect(await actions.save({ ...vitamin, text: 'Other' })).toEqual({ ok: false, reason: REMINDER_SAVE_FAILED })
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
    expect(cancelReminderIds).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  })
})

describe('overlapping writes', () => {
  it('keeps both reminders when two saves overlap', async () => {
    const { actions, state } = setup([])
    const pump: Reminder = { ...vitamin, slot: 1, text: 'Pump' }
    await Promise.all([actions.save(vitamin), actions.save(pump)])
    expect(state.getSnapshot().reminderList).toEqual([vitamin, pump])
  })

  it('gives two overlapping saves of new reminders their own slots', async () => {
    const { actions, state } = setup([])
    const { slot: _slot, ...draft } = vitamin
    await Promise.all([actions.save(draft), actions.save({ ...draft, text: 'Pump' })])
    expect(state.getSnapshot().reminderList).toEqual([vitamin, { ...vitamin, slot: 1, text: 'Pump' }])
  })

  it('keeps a reminder saved while a delete was in flight', async () => {
    const { actions, state } = setup([firedOnce])
    await Promise.all([actions.remove(firedOnce.slot), actions.save(vitamin)])
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
  })
})

describe('unreadable stored slots', () => {
  it('a new reminder skips a slot the store holds but could not read', async () => {
    const { actions, store } = setup([], { occupiedReminderSlots: () => Promise.resolve([0]) })
    const { slot: _slot, ...draft } = vitamin
    expect(await actions.save(draft)).toEqual({ ok: true, reminder: { ...vitamin, slot: 1 } })
    expect(store.saveReminder).toHaveBeenCalledWith({ ...vitamin, slot: 1 })
  })
})

describe('reminder list not loaded', () => {
  it('refuses save and delete with a reason until the list has loaded, so slot 0 is never overwritten', async () => {
    const state = createAppStateStore()
    const store: ReminderWriter = { saveReminder: vi.fn(() => Promise.resolve()), deleteReminder: vi.fn(() => Promise.resolve()), occupiedReminderSlots: () => Promise.resolve([]) }
    const actions = createReminderActions({ state, store, cancelReminderIds: () => Promise.resolve(), now: () => NOW })
    const { slot: _slot, ...draft } = vitamin
    expect(await actions.save(draft)).toEqual({ ok: false, reason: REMINDERS_NOT_LOADED })
    expect(await actions.remove(0)).toEqual({ ok: false, reason: REMINDERS_NOT_LOADED })
    expect(store.saveReminder).not.toHaveBeenCalled()
    expect(store.deleteReminder).not.toHaveBeenCalled()
  })
})

describe('failed cancel', () => {
  it('tells the parent the old alert may still ring', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    state.setReminderList([vitamin])
    const store: ReminderWriter = { saveReminder: vi.fn(() => Promise.resolve()), deleteReminder: vi.fn(() => Promise.resolve()), occupiedReminderSlots: () => Promise.resolve([]) }
    const cancelReminderIds = () => Promise.reject(new Error('plugin busy'))
    const actions = createReminderActions({ state, store, cancelReminderIds, now: () => NOW })
    expect(await actions.remove(vitamin.slot)).toEqual({ ok: true })
    expect(state.getSnapshot().toast).toEqual({ text: REMINDER_CANCEL_FAILED })
  })
})

describe('createReminderActions.remove', () => {
  it('deletes a fired one-off, cancelling its ids before the state update', async () => {
    const { actions, store, order, state } = setup([vitamin, firedOnce])
    expect(await actions.remove(firedOnce.slot)).toEqual({ ok: true })
    expect(store.deleteReminder).toHaveBeenCalledWith(firedOnce.slot)
    expect(order).toEqual([`cancel:${reminderIds(firedOnce).join(',')}`, 'state'])
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
  })

  it('returns the reason and changes nothing when the delete fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { actions, state, cancelReminderIds } = setup([vitamin], { deleteReminder: () => Promise.reject(new Error('locked')) })
    expect(await actions.remove(vitamin.slot)).toEqual({ ok: false, reason: REMINDER_DELETE_FAILED })
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
    expect(cancelReminderIds).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalled()
  })

  it('says so when the slot holds no reminder', async () => {
    const { actions, store } = setup()
    expect(await actions.remove(3)).toEqual({ ok: false, reason: REMINDER_NOT_FOUND })
    expect(store.deleteReminder).not.toHaveBeenCalled()
  })
})
