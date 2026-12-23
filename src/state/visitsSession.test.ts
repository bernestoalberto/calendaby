import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Appointment } from '../domain/appointments'
import type { CalendarEvent } from '../domain/calendar.model'
import { loadAlertSettings, readStoredAppointments, serializeAppointments } from './alertSettingsLoad'
import { createAppStateStore } from './appStateStore'
import type { VisitsApi } from './visits.model'
import { GMAIL_CHECK_MS, visitsSession } from './visitsSession'

const A = 'user_a'
const B = 'user_b'
const T0 = 1_797_000_000_000
const OLD: Appointment = { id: 'old', title: 'Checkup', startsAt: T0, status: 'confirmed', health: true }
const FOUND: Appointment = { id: 'found', title: 'Vaccines', startsAt: T0, status: 'proposed', health: true }
const EVENT: CalendarEvent = { id: 'e1', title: 'Dentist', startsAt: T0, endsAt: T0 + 1, allDay: false }
const GOOGLE = { connected: true, email: 'dad@example.com', scopes: [] }

afterEach(() => vi.restoreAllMocks())

/** An answer the test sends when it wants to. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

/** One phone: its storage, clock and app state outlive the account sessions opened on it. */
function phone(saved?: string) {
  const settings = new Map<string, string>(saved ? [['appointments', saved]] : [])
  const store = {
    getSetting: vi.fn(async (key: string) => settings.get(key)),
    setSetting: vi.fn(async (key: string, value: string) => void settings.set(key, value)),
  }
  const appState = createAppStateStore()
  appState.setReminders(true)
  appState.setNotifAccess('granted')
  appState.markAlertSettingsLoaded()
  const notify = vi.fn(async () => true)
  const cancelVisitAlerts = vi.fn(async () => undefined)
  const clock = { now: T0 }
  const open = (accountId: string | undefined, over: Partial<VisitsApi> = {}) => {
    const api = {
      listAppointments: vi.fn<VisitsApi['listAppointments']>(over.listAppointments ?? (async () => [OLD])),
      listCalendar: vi.fn<VisitsApi['listCalendar']>(over.listCalendar ?? (async () => [EVENT])),
      importAppointments: vi.fn<VisitsApi['importAppointments']>(over.importAppointments ?? (async () => undefined)),
      setStatus: vi.fn<VisitsApi['setStatus']>(over.setStatus ?? (async () => undefined)),
      googleStatus: vi.fn<VisitsApi['googleStatus']>(over.googleStatus ?? (async () => ({ connected: false }))),
    }
    const session = visitsSession({ accountId, api, store, appState, baby: () => 'Mia', notify, cancelVisitAlerts, now: () => clock.now })
    return { api, session, ids: () => session.getSnapshot().appointments.map((a) => a.id) }
  }
  return { settings, store, appState, notify, cancelVisitAlerts, clock, open }
}

const savedFor = (settings: Map<string, string>, accountId: string) => readStoredAppointments(settings.get('appointments'), accountId)

describe('the saved list', () => {
  it('is shown to its owner, and the list counts as read only then', async () => {
    const { session, ids } = phone(serializeAppointments(A, [OLD])).open(A)
    expect(session.getSnapshot().listRead).toBe(false)
    await session.loadSaved()
    expect(session.getSnapshot().listRead).toBe(true)
    expect(ids()).toEqual(['old'])
  })

  it('reads as empty for another account', async () => {
    const { session, ids } = phone(serializeAppointments(A, [OLD])).open(B)
    await session.loadSaved()
    expect(session.getSnapshot().listRead).toBe(true)
    expect(ids()).toEqual([])
  })

  it('cancels the visit alerts of another owner before its own can be synced', async () => {
    const { cancelVisitAlerts, open } = phone(serializeAppointments(A, [OLD]))
    const { session } = open(B)
    cancelVisitAlerts.mockImplementation(async () => void expect(session.getSnapshot().listRead).toBe(false))
    await session.loadSaved()
    expect(cancelVisitAlerts).toHaveBeenCalledOnce()
  })

  it.each([
    ['its own list', serializeAppointments(A, [OLD])],
    ['the old format', JSON.stringify([OLD])],
    ['nothing saved', undefined],
  ])('keeps the visit alerts for %s', async (_name, saved) => {
    const { cancelVisitAlerts, open } = phone(saved)
    await open(A).session.loadSaved()
    expect(cancelVisitAlerts).not.toHaveBeenCalled()
  })

  it('keeps its own new alerts when the old list is read again before the new one is stored', async () => {
    const { store, cancelVisitAlerts, open } = phone(serializeAppointments(A, [OLD]))
    store.setSetting.mockResolvedValue(undefined)
    const { session } = open(B)
    await session.refresh(false)
    await session.loadSaved()
    expect(cancelVisitAlerts).not.toHaveBeenCalled()
  })

  it('a failed read rejects and leaves the list unread, so no alert is synced from an empty list', async () => {
    const { store, open } = phone()
    store.getSetting.mockRejectedValueOnce(new Error('db busy'))
    const { session } = open(A)
    await expect(session.loadSaved()).rejects.toThrow('db busy')
    expect(session.getSnapshot().listRead).toBe(false)
  })

  it('a retried read cannot show the list of the old account after a switch', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { store, appState, open } = phone(serializeAppointments(A, [OLD]))
    store.getSetting.mockRejectedValueOnce(new Error('db busy'))
    const a = open(A)
    const b = open(B)
    await loadAlertSettings({
      state: appState,
      softReads: {},
      requiredReads: { appointments: a.session.loadSaved },
      listReminders: async () => [],
      wait: async () => a.session.stop(),
    })
    expect(a.ids()).toEqual([])
    expect(b.ids()).toEqual([])
    expect(store.getSetting).toHaveBeenCalledOnce()
  })

  it('does not replace a list fetched while it was being read', async () => {
    const { session, ids } = phone(serializeAppointments(A, [OLD])).open(A, { listAppointments: async () => [FOUND] })
    const reading = session.loadSaved()
    await session.googleReturned(GOOGLE)
    await reading
    await session.loadSaved()
    expect(ids()).toEqual(['found'])
  })
})

describe('fetching', () => {
  it('saves the list for its account', async () => {
    const { settings, open } = phone()
    await open(A).session.refresh(false)
    expect(savedFor(settings, A).list.map((a) => a.id)).toEqual(['old'])
  })

  it('saves nothing when the account is not known', async () => {
    const { settings, open } = phone()
    const { session, ids } = open(undefined)
    await session.refresh(false)
    expect(ids()).toEqual(['old'])
    expect(settings.has('appointments')).toBe(false)
  })

  it('reads the calendar only on the Visits tab with Google connected', async () => {
    const { appState, open } = phone()
    const { session, api } = open(A)
    await session.refresh(true)
    expect(api.listCalendar).not.toHaveBeenCalled()
    appState.setTab('calendar')
    await session.refresh(false)
    expect(api.listCalendar).not.toHaveBeenCalled()
    await session.refresh(true)
    expect(session.getSnapshot().calEvents).toEqual([EVENT])
  })

  it('shows a calendar failure, and clears it when the next try works', async () => {
    const { appState, open } = phone()
    appState.setTab('calendar')
    const { session, api } = open(A)
    api.listCalendar.mockRejectedValueOnce(new Error('offline'))
    await session.refresh(true)
    expect(session.getSnapshot().calError).toBe("Couldn't load your calendar (offline).")
    await session.refresh(true)
    expect(session.getSnapshot().calError).toBeUndefined()
  })

  it('sends a decision and fetches again, even when the decision failed', async () => {
    const { session, api } = phone().open(A, { setStatus: () => Promise.reject(new Error('offline')) })
    await session.decide('found', 'confirmed')
    expect(api.setStatus).toHaveBeenCalledWith('found', 'confirmed')
    expect(api.listAppointments).toHaveBeenCalledOnce()
  })
})

describe('announcing finds', () => {
  it('announces a find that is not in the saved list', async () => {
    const { notify, open } = phone(serializeAppointments(A, [OLD]))
    const { session } = open(A, { listAppointments: async () => [OLD, FOUND] })
    await session.loadSaved()
    await session.refresh(false)
    await session.refresh(false)
    expect(notify).toHaveBeenCalledOnce()
  })

  it('does not announce the first list after a switch, but does announce a later find', async () => {
    const { notify, open } = phone(serializeAppointments(A, [OLD]))
    const { session, api } = open(B, { listAppointments: async () => [FOUND] })
    await session.loadSaved()
    await session.refresh(false)
    expect(notify).not.toHaveBeenCalled()
    api.listAppointments.mockResolvedValue([FOUND, { ...FOUND, id: 'later' }])
    await session.refresh(false)
    expect(notify).toHaveBeenCalledOnce()
  })

  it('does not announce a find on the Visits tab', async () => {
    const { appState, notify, open } = phone(serializeAppointments(A, [OLD]))
    appState.setTab('calendar')
    const { session, api } = open(A, { listAppointments: async () => [OLD, FOUND] })
    await session.loadSaved()
    await session.checkGmail()
    api.listAppointments.mockResolvedValue([OLD, FOUND, { ...FOUND, id: 'later' }])
    await session.refresh(true)
    expect(notify).not.toHaveBeenCalled()
  })
})

describe('the quiet Gmail check', () => {
  it('runs at most every 30 minutes, counted per account', async () => {
    const { clock, open } = phone()
    const a = open(A)
    await a.session.checkGmail()
    clock.now += GMAIL_CHECK_MS - 1
    await a.session.checkGmail()
    expect(a.api.importAppointments).toHaveBeenCalledOnce()
    const b = open(B)
    await b.session.checkGmail()
    expect(b.api.importAppointments).toHaveBeenCalledOnce()
    clock.now += 1
    await a.session.checkGmail()
    expect(a.api.importAppointments).toHaveBeenCalledTimes(2)
  })

  it('a failure is logged and not shown', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { session } = phone().open(A, { importAppointments: () => Promise.reject(new Error('offline')) })
    await session.checkGmail()
    expect(warn).toHaveBeenCalledOnce()
    expect(session.getSnapshot().calError).toBeUndefined()
  })
})

describe('Google', () => {
  it('shows the connected account', async () => {
    const { session } = phone().open(A, { googleStatus: async () => GOOGLE })
    await session.loadGoogleStatus()
    expect(session.getSnapshot()).toMatchObject({ googleConnected: true, googleEmail: 'dad@example.com' })
  })

  it('an Android return clears the errors and runs one sync', async () => {
    const { session, api } = phone().open(A)
    session.googleFailed(new Error('Google access was cancelled.'))
    expect(session.getSnapshot().connectError).toBe('Google access was cancelled.')
    const returned = session.googleReturned(GOOGLE)
    // Being connected also starts the quiet check.
    await Promise.all([returned, session.checkGmail()])
    expect(api.importAppointments).toHaveBeenCalledOnce()
    expect(session.getSnapshot()).toMatchObject({ googleConnected: true, connectError: undefined, calBusy: false })
  })

  it('a return without the permission does not sync', async () => {
    const { session, api } = phone().open(A)
    await session.googleReturned({ connected: false, scopes: [] })
    expect(api.importAppointments).not.toHaveBeenCalled()
  })

  it('a stopped session ignores a return', async () => {
    const { session, api } = phone().open(A)
    session.stop()
    await session.googleReturned(GOOGLE)
    expect(api.importAppointments).not.toHaveBeenCalled()
    expect(session.getSnapshot().googleConnected).toBe(false)
  })

  it('shows why connecting failed', async () => {
    const { session } = phone().open(A)
    const connecting = session.connect(() => Promise.reject(new Error('blocked')))
    expect(session.getSnapshot().connecting).toBe(true)
    await connecting
    expect(session.getSnapshot()).toMatchObject({ connecting: false, connectError: 'blocked' })
  })

  it('shows a failed Gmail sync', async () => {
    const { session } = phone().open(A, { importAppointments: () => Promise.reject(new Error('offline')) })
    await session.syncGmail()
    expect(session.getSnapshot()).toMatchObject({ calBusy: false, calError: "Couldn't read Gmail (offline)." })
  })
})

describe('switching accounts', () => {
  it('a late answer for the old account is not shown, saved or announced', async () => {
    const { settings, notify, open } = phone(serializeAppointments(A, [OLD]))
    const late = deferred<Appointment[]>()
    const a = open(A, { listAppointments: () => late.promise })
    await a.session.loadSaved()
    const fetching = a.session.refresh(false)
    a.session.stop()
    const b = open(B, { listAppointments: async () => [{ ...OLD, id: 'b1' }] })
    await b.session.loadSaved()
    await b.session.refresh(false)
    late.resolve([OLD, FOUND])
    await fetching
    expect(b.ids()).toEqual(['b1'])
    expect(a.ids()).toEqual(['old'])
    expect(savedFor(settings, B).list.map((x) => x.id)).toEqual(['b1'])
    expect(notify).not.toHaveBeenCalled()
  })

  it.each(['syncGmail', 'checkGmail'] as const)('%s stops after the import when the account changed', async (run) => {
    const importing = deferred<undefined>()
    const { session, api } = phone().open(A, { importAppointments: () => importing.promise })
    const running = session[run]()
    session.stop()
    importing.resolve(undefined)
    await running
    expect(api.listAppointments).not.toHaveBeenCalled()
  })

  it('the new session starts empty', async () => {
    const { appState, open } = phone()
    appState.setTab('calendar')
    const a = open(A)
    await a.session.refresh(true)
    a.session.googleFailed(new Error('x'))
    expect(open(B).session.getSnapshot()).toEqual({
      appointments: [],
      calEvents: [],
      listRead: false,
      calBusy: false,
      googleConnected: false,
      connecting: false,
    })
  })

  it('tells subscribers about changes, and works again when StrictMode restarts it', async () => {
    const { session, ids } = phone().open(A)
    const listener = vi.fn()
    const off = session.subscribe(listener)
    session.stop()
    session.start()
    await session.refresh(false)
    expect(ids()).toEqual(['old'])
    expect(listener).toHaveBeenCalled()
    listener.mockClear()
    off()
    await session.refresh(false)
    expect(listener).not.toHaveBeenCalled()
  })
})
