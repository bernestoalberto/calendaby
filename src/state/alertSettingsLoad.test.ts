import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Reminder } from '../domain/reminders.model'
import { createAppStateStore } from './appStateStore'
import { ALERT_SETTINGS_LOAD_FAILED_TOAST, loadAlertSettings, readStoredAppointments, REMINDERS_LOAD_FAILED_TOAST } from './alertSettingsLoad'

const vitamin: Reminder = { slot: 0, text: 'Vitamin D', time: '08:30', repeat: { kind: 'daily' }, enabled: true }
const noWait = () => Promise.resolve()

afterEach(() => vi.restoreAllMocks())

describe('loadAlertSettings', () => {
  it('stores the reminders and marks the settings loaded when every read works', async () => {
    const state = createAppStateStore()
    await loadAlertSettings({ state, softReads: { features: Promise.resolve() }, listReminders: () => Promise.resolve([vitamin]), wait: noWait, requiredReads: {} })
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
    expect(state.getSnapshot().alertSettingsLoaded).toBe(true)
  })

  it('logs a failed soft read and still marks the settings loaded', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    const softReads = { appointments: Promise.reject(new SyntaxError('bad JSON')) }
    await loadAlertSettings({ state, softReads, listReminders: () => Promise.resolve([]), wait: noWait, requiredReads: {} })
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('appointments'), expect.any(SyntaxError))
    expect(state.getSnapshot().alertSettingsLoaded).toBe(true)
  })

  it('retries a failed reminder read and tells the parent, without marking loaded meanwhile', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    const listReminders = vi.fn<() => Promise<Reminder[]>>().mockRejectedValueOnce(new Error('db busy')).mockResolvedValueOnce([vitamin])
    const loadedAtRetry: boolean[] = []
    const wait = () => {
      loadedAtRetry.push(state.getSnapshot().alertSettingsLoaded)
      return Promise.resolve()
    }
    await loadAlertSettings({ state, softReads: {}, listReminders, wait, requiredReads: {} })
    expect(loadedAtRetry).toEqual([false])
    expect(listReminders).toHaveBeenCalledTimes(2)
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
    expect(state.getSnapshot().alertSettingsLoaded).toBe(true)
  })

  it('never marks loaded when reminders cannot be read, so pending reminder alerts stay untouched', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    const listReminders = vi.fn(() => Promise.reject(new Error('db gone')))
    await loadAlertSettings({ state, softReads: {}, listReminders, wait: noWait, requiredReads: {} })
    expect(state.getSnapshot().alertSettingsLoaded).toBe(false)
    expect(state.getSnapshot().toast).toEqual({ text: REMINDERS_LOAD_FAILED_TOAST })
    expect(warn).toHaveBeenCalled()
  })
})

describe('reminder list load', () => {
  it('sets the list when its own read works, even if another required read fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    const access = () => Promise.reject(new Error('db busy'))
    await loadAlertSettings({ state, softReads: {}, requiredReads: { access }, listReminders: () => Promise.resolve([vitamin]), wait: noWait })
    expect(state.getSnapshot().reminderList).toEqual([vitamin])
    expect(state.getSnapshot().reminderListLoaded).toBe(true)
    expect(state.getSnapshot().alertSettingsLoaded).toBe(false)
  })
})

describe('required alert reads', () => {
  it.each(['reminders switch', 'access', 'appointments'])('a failed %s read is retried, toasts, and never marks loaded', async (name) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    const read = vi.fn(() => Promise.reject(new Error('db busy')))
    await loadAlertSettings({ state, softReads: {}, requiredReads: { [name]: read }, listReminders: () => Promise.resolve([]), wait: noWait })
    expect(read).toHaveBeenCalledTimes(3)
    expect(state.getSnapshot().toast).toEqual({ text: ALERT_SETTINGS_LOAD_FAILED_TOAST })
    expect(state.getSnapshot().alertSettingsLoaded).toBe(false)
  })

  it('a required read that works on retry marks loaded', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const state = createAppStateStore()
    const read = vi.fn<() => Promise<unknown>>().mockRejectedValueOnce(new Error('db busy')).mockResolvedValueOnce(undefined)
    await loadAlertSettings({ state, softReads: {}, requiredReads: { access: read }, listReminders: () => Promise.resolve([]), wait: noWait })
    expect(read).toHaveBeenCalledTimes(2)
    expect(state.getSnapshot().alertSettingsLoaded).toBe(true)
  })
})
describe('readStoredAppointments', () => {
  const VISIT = { id: 'a1', title: 'Checkup', startsAt: 1_797_000_000_000, status: 'confirmed' }

  it('a stored value that is not JSON is logged and read as an empty cache, so the alert load still completes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readStoredAppointments('{not json')).toEqual({ list: [], saved: false })
    expect(warn).toHaveBeenCalled()
    const state = createAppStateStore()
    await loadAlertSettings({
      state,
      softReads: {},
      requiredReads: { appointments: () => Promise.resolve('{not json').then(readStoredAppointments) },
      listReminders: () => Promise.resolve([]),
      wait: noWait,
    })
    expect(state.getSnapshot().alertSettingsLoaded).toBe(true)
  })

  it('no stored value is an empty first run', () => {
    expect(readStoredAppointments(undefined)).toEqual({ list: [], saved: false })
  })

  it('a stored list that fails the schema is an empty cache', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readStoredAppointments('[{"id":1}]')).toEqual({ list: [], saved: false })
  })

  it('a valid stored list is returned and marked saved', () => {
    const { list, saved } = readStoredAppointments(JSON.stringify([VISIT]))
    expect(saved).toBe(true)
    expect(list.map((a) => a.id)).toEqual(['a1'])
  })

  it('keeps whether each stored visit is a health visit', () => {
    const { list } = readStoredAppointments(JSON.stringify([{ ...VISIT, health: false }, { ...VISIT, health: true }, VISIT]))
    expect(list.map((a) => a.health)).toEqual([false, true, undefined])
  })
})
