import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Appointment } from '../domain/appointments'
import type { Reminder } from '../domain/reminders.model'
import { createAppStateStore } from './appStateStore'
import { ALERT_SETTINGS_LOAD_FAILED_TOAST, loadAlertSettings, readStoredAppointments, REMINDERS_LOAD_FAILED_TOAST, serializeAppointments } from './alertSettingsLoad'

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
  const OWNER = 'user_a'
  const VISIT: Appointment = { id: 'a1', title: 'Checkup', startsAt: 1_797_000_000_000, status: 'confirmed' }
  const EMPTY = { list: [], saved: false }

  it('a stored value that is not JSON is logged without its contents, so the alert load still completes', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readStoredAppointments('{private visit', OWNER)).toEqual(EMPTY)
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls.flat().map(String).join(' ')).not.toContain('private')
    const state = createAppStateStore()
    await loadAlertSettings({
      state,
      softReads: {},
      requiredReads: { appointments: () => Promise.resolve('{not json').then((v) => readStoredAppointments(v, OWNER)) },
      listReminders: () => Promise.resolve([]),
      wait: noWait,
    })
    expect(state.getSnapshot().alertSettingsLoaded).toBe(true)
  })

  it('no stored value is an empty first run', () => {
    expect(readStoredAppointments(undefined, OWNER)).toEqual(EMPTY)
  })

  it.each([
    ['a list that fails the schema', JSON.stringify({ owner: OWNER, list: [{ id: 1 }] })],
    ['an object with no owner', JSON.stringify({ list: [VISIT] })],
    ['null', 'null'],
  ])('%s is logged and read as an empty cache', (_name, value) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readStoredAppointments(value, OWNER)).toEqual(EMPTY)
    expect(warn).toHaveBeenCalledOnce()
  })

  it('the same account gets its saved list back', () => {
    const { list, saved } = readStoredAppointments(serializeAppointments(OWNER, [VISIT]), OWNER)
    expect(saved).toBe(true)
    expect(list.map((a) => a.id)).toEqual(['a1'])
  })

  it('a saved empty list still counts as saved', () => {
    expect(readStoredAppointments(serializeAppointments(OWNER, []), OWNER)).toEqual({ list: [], saved: true })
  })

  it.each([
    ['no known account', serializeAppointments(OWNER, [VISIT]), undefined],
    ['the old format without an owner', JSON.stringify([VISIT]), OWNER],
  ])('%s reads as empty and logs nothing', (_name, value, accountId) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readStoredAppointments(value, accountId)).toEqual(EMPTY)
    expect(warn).not.toHaveBeenCalled()
  })

  it('another account reads as empty, and the result says whose it is not', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(readStoredAppointments(serializeAppointments(OWNER, [VISIT]), 'user_b')).toEqual({ ...EMPTY, otherOwner: true })
    expect(warn).not.toHaveBeenCalled()
  })

  it('keeps whether each stored visit is a health visit', () => {
    const visits = [{ ...VISIT, health: false }, { ...VISIT, health: true }, VISIT]
    const { list } = readStoredAppointments(serializeAppointments(OWNER, visits), OWNER)
    expect(list.map((a) => a.health)).toEqual([false, true, undefined])
  })
})
