import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NapAlert } from './domain/notifications.model'
import type { LockScreenChoice, LockScreenSource } from './notifications.model'
import type { SchedulePayload } from './notifications.test.model'

const ln = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  createChannel: vi.fn(),
  cancel: vi.fn(),
  schedule: vi.fn(),
  getPending: vi.fn(),
  getDeliveredNotifications: vi.fn(),
  removeAllDeliveredNotifications: vi.fn(),
  removeDeliveredNotificationsById: vi.fn(),
}))
const ANDROID = 'android'
const IOS = 'ios'
const env = vi.hoisted(() => ({ platform: 'android' }))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => env.platform } }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: ln }))

const ROWS: LockScreenChoice[] = [
  { id: 'show', label: 'Show', hint: '', sort: 0, genericTitle: null, genericBody: null },
  { id: 'hide', label: 'Hide', hint: '', sort: 1, genericTitle: 'Calendaby', genericBody: 'You have a reminder' },
  { id: 'off', label: 'Off', hint: '', sort: 2, genericTitle: null, genericBody: null },
]
const BABY = 'Mia'
const ALERT_TEXT = 'nap window opens'
const FUTURE = Date.now() + 3_600_000
const alert = (id: number): NapAlert => ({ id, at: FUTURE + id, title: `${BABY}: nap`, body: ALERT_TEXT, kind: 'routine' })

type Notifications = typeof import('./notifications')
type Privacy = typeof import('./notificationPrivacy')

let mode = 'show'
const source: LockScreenSource = { setting: (k) => (k === 'lockScreen' ? mode : undefined), lockScreenChoices: () => ROWS }

async function load(bind = true): Promise<{ n: Notifications; p: Privacy }> {
  vi.resetModules()
  const p = await import('./notificationPrivacy')
  if (bind) p.bindNotificationPrivacy(source)
  return { n: await import('./notifications'), p }
}

const scheduledPayloads = (): SchedulePayload[] => ln.schedule.mock.calls.map(([arg]) => arg as SchedulePayload)
const lastIds = () => scheduledPayloads().at(-1)?.notifications.map((x) => x.id)

beforeEach(() => {
  mode = 'show'
  env.platform = ANDROID
  for (const f of Object.values(ln)) f.mockReset()
  ln.checkPermissions.mockResolvedValue({ display: 'granted' })
  ln.requestPermissions.mockResolvedValue({ display: 'granted' })
  ln.createChannel.mockResolvedValue(undefined)
  ln.cancel.mockResolvedValue(undefined)
  ln.schedule.mockResolvedValue(undefined)
  ln.getPending.mockResolvedValue({ notifications: [] })
  ln.getDeliveredNotifications.mockResolvedValue({ notifications: [] })
  ln.removeAllDeliveredNotifications.mockResolvedValue(undefined)
  ln.removeDeliveredNotificationsById.mockResolvedValue(undefined)
})

describe('Android notifications follow the lock screen policy', () => {
  it('schedules nothing and reports false while the policy is unbound', async () => {
    const { n } = await load(false)
    await n.syncNapNotifications(true, [alert(1)])
    expect(await n.notifyNow('t', 'b')).toBe(false)
    expect(await n.sendTestNotification(BABY)).toBe(false)
    expect(ln.schedule).not.toHaveBeenCalled()
  })

  it.each(['show', 'hide', 'off'])('tags all three call sites with %s', async (m) => {
    mode = m
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    await n.notifyNow(`${BABY}: woke`, ALERT_TEXT)
    await n.sendTestNotification(BABY)
    const all = scheduledPayloads().flatMap((p) => p.notifications)
    expect(all).toHaveLength(3)
    for (const x of all) expect(x.extra).toEqual({ lockScreen: m })
  })

  it('in hide, neither the baby name nor the alert text appears in any schedule payload', async () => {
    mode = 'hide'
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    await n.notifyNow(`${BABY}: woke`, ALERT_TEXT)
    await n.sendTestNotification(BABY)
    const text = JSON.stringify(scheduledPayloads())
    expect(text).not.toContain(BABY)
    expect(text).not.toContain(ALERT_TEXT)
    expect(text).toContain('You have a reminder')
  })
})

describe('cancelVisitAlerts', () => {
  const FIRST_VISIT = 200_000
  const LAST_VISIT = 289_999
  const LEGACY_VISITS = [1000, 1059]
  const OTHERS = [101, 999, 1060, 5000, 199_999, 290_000, 300_000, 500_000]
  const VISITS = [...LEGACY_VISITS, FIRST_VISIT, LAST_VISIT]
  const records = (ids: number[]) => ({ notifications: ids.map((id) => ({ id })) })
  const cancelled = () => ln.cancel.mock.calls.flatMap(([arg]) => (arg as { notifications: { id: number }[] }).notifications.map((x) => x.id))
  const scheduledIds = () => scheduledPayloads().flatMap((p) => p.notifications.map((x) => x.id))

  it('after a restart, removes pending and delivered visits by id and leaves every other alert', async () => {
    ln.getPending.mockResolvedValue(records([...OTHERS, ...VISITS]))
    ln.getDeliveredNotifications.mockResolvedValue(records([...OTHERS, LAST_VISIT]))
    const { n } = await load(false)
    await n.cancelVisitAlerts()
    expect(cancelled()).toEqual(VISITS)
    expect(ln.removeDeliveredNotificationsById.mock.calls).toEqual([[{ ids: [LAST_VISIT] }]])
    expect(ln.removeAllDeliveredNotifications).not.toHaveBeenCalled()
  })

  it('runs after a sync that was already queued', async () => {
    const pending = new Set<number>()
    ln.schedule.mockImplementation(async (arg: SchedulePayload) => arg.notifications.forEach((x) => pending.add(x.id)))
    ln.getPending.mockImplementation(async () => records([...pending]))
    const { n } = await load()
    const syncing = n.syncNapNotifications(true, [alert(1), alert(FIRST_VISIT)])
    await Promise.all([syncing, n.cancelVisitAlerts()])
    expect(cancelled()).toContain(FIRST_VISIT)
    expect(cancelled().slice(-1)).toEqual([FIRST_VISIT])
  })

  it('a lock screen change afterwards does not bring the visits back', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1), alert(FIRST_VISIT)])
    await n.cancelVisitAlerts()
    ln.schedule.mockClear()
    mode = 'hide'
    await n.rescheduleForLockScreen(false)
    expect(scheduledIds()).toEqual([1])
  })

  it('the next account can schedule the same visit again, even when it asks before the cancel ran', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(FIRST_VISIT)])
    ln.schedule.mockClear()
    await Promise.all([n.cancelVisitAlerts(), n.syncNapNotifications(true, [alert(FIRST_VISIT)])])
    expect(scheduledIds()).toEqual([FIRST_VISIT])
    mode = 'hide'
    await n.rescheduleForLockScreen(false)
    expect(lastIds()).toEqual([FIRST_VISIT])
  })

  it.each([
    ['pending', ln.getPending, () => ln.removeDeliveredNotificationsById],
    ['delivered', ln.getDeliveredNotifications, () => ln.cancel],
  ])('a failed read of the %s list does not block the other', async (_name, broken, other) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    ln.getPending.mockResolvedValue(records([FIRST_VISIT]))
    ln.getDeliveredNotifications.mockResolvedValue(records([LAST_VISIT]))
    broken.mockReset().mockRejectedValue(new Error('busy'))
    const { n } = await load()
    await n.cancelVisitAlerts()
    expect(other()).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('after a restart, a failed cancel is tried again by the next sync, once, and keeps the visits it schedules', async () => {
    // Android's first sync cancels every pending alert anyway; iOS has only the retry.
    env.platform = IOS
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    ln.getPending.mockRejectedValueOnce(new Error('busy')).mockResolvedValue(records([LAST_VISIT]))
    const { n } = await load()
    await n.cancelVisitAlerts()
    expect(cancelled()).toEqual([])
    await n.syncNapNotifications(true, [alert(FIRST_VISIT)])
    await n.syncNapNotifications(true, [alert(FIRST_VISIT), alert(1)])
    expect(cancelled().filter((id) => id === LAST_VISIT)).toHaveLength(1)
    expect(cancelled()).not.toContain(FIRST_VISIT)
    expect(scheduledIds()).toEqual([FIRST_VISIT, 1])
    warn.mockRestore()
  })

  it('a failure is logged, not thrown, and the next sync cancels the visits', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(FIRST_VISIT)])
    ln.getPending.mockRejectedValueOnce(new Error('busy')).mockResolvedValue(records([FIRST_VISIT]))
    await n.cancelVisitAlerts()
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
    await n.syncNapNotifications(true, [])
    expect(cancelled()).toContain(FIRST_VISIT)
  })
})

describe('reminders survive a restart and an overdue one is kept', () => {
  const OVERDUE_ID = 300_000
  const FUTURE_ID = 300_008
  const reminder = (id: number): NapAlert => ({ id, at: FUTURE + id, title: `${BABY}: reminder`, body: ALERT_TEXT, kind: 'reminder' })
  const cancelled = () => ln.cancel.mock.calls.flatMap(([arg]) => (arg as { notifications: { id: number }[] }).notifications.map((x) => x.id))

  it('the first sync after start schedules every future reminder again, even when a record is pending', async () => {
    ln.getPending.mockResolvedValue({ notifications: [{ id: FUTURE_ID }] })
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FUTURE_ID)])
    expect(lastIds()).toEqual([FUTURE_ID])
  })

  it('no sync and no looser lock screen change cancels a kept overdue reminder', async () => {
    mode = 'hide'
    ln.getPending.mockResolvedValue({ notifications: [{ id: OVERDUE_ID }, { id: FUTURE_ID }] })
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FUTURE_ID)], [OVERDUE_ID])
    await n.syncNapNotifications(true, [], [OVERDUE_ID])
    mode = 'show'
    await n.rescheduleForLockScreen(false)
    expect(cancelled()).not.toContain(OVERDUE_ID)
    expect(cancelled()).toContain(FUTURE_ID)
  })

  it('once the id leaves the keep set (edit, disable, delete, switch off) it is cancelled', async () => {
    ln.getPending.mockResolvedValue({ notifications: [{ id: OVERDUE_ID }] })
    const { n } = await load()
    await n.syncNapNotifications(true, [], [OVERDUE_ID])
    expect(cancelled()).not.toContain(OVERDUE_ID)
    mode = 'hide'
    await n.syncNapNotifications(false, [])
    expect(cancelled()).toContain(OVERDUE_ID)
  })

  it('at cold start a kept daily reminder with a pending record is left alone, so it can still ring today', async () => {
    const daily: NapAlert = { ...reminder(OVERDUE_ID), repeat: { hour: 9, minute: 0 } }
    ln.getPending.mockResolvedValue({ notifications: [{ id: OVERDUE_ID }] })
    const { n } = await load()
    await n.syncNapNotifications(true, [daily, reminder(FUTURE_ID)], [OVERDUE_ID])
    const ids = scheduledPayloads().flatMap((p) => p.notifications.map((x) => x.id))
    expect(ids).toEqual([FUTURE_ID])
  })

  it('a kept id whose cancel was skipped is cancelled once it leaves keep (delete)', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(OVERDUE_ID)])
    await n.syncNapNotifications(true, [], [OVERDUE_ID])
    expect(cancelled()).not.toContain(OVERDUE_ID)
    await n.syncNapNotifications(true, [])
    expect(cancelled()).toContain(OVERDUE_ID)
  })

  it('a fired one-off released after the grace window stays in the shade', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(OVERDUE_ID)])
    await n.syncNapNotifications(true, [], [OVERDUE_ID])
    await n.syncNapNotifications(true, [])
    expect(cancelled()).toContain(OVERDUE_ID)
    const dismissed = ln.removeDeliveredNotificationsById.mock.calls.flatMap(([arg]) => (arg as { ids: number[] }).ids)
    expect(dismissed).not.toContain(OVERDUE_ID)
  })

  it('cancelReminderIds cancels a kept id', async () => {
    ln.getPending.mockResolvedValue({ notifications: [{ id: OVERDUE_ID }] })
    const { n } = await load()
    await n.syncNapNotifications(true, [], [OVERDUE_ID])
    await n.cancelReminderIds([OVERDUE_ID])
    expect(cancelled()).toContain(OVERDUE_ID)
  })

  it('a failed cancelReminderIds rejects and the next sync still cancels the id', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [])
    ln.cancel.mockRejectedValueOnce(new Error('busy'))
    await expect(n.cancelReminderIds([OVERDUE_ID])).rejects.toThrow('busy')
    ln.cancel.mockClear()
    ln.getPending.mockResolvedValue({ notifications: [{ id: OVERDUE_ID }] })
    await n.syncNapNotifications(true, [])
    expect(cancelled()).toContain(OVERDUE_ID)
  })

  it('a stricter choice before any sync request cancels every pending alert (fail closed)', async () => {
    const NAP_ID = 1
    ln.getPending.mockResolvedValue({ notifications: [{ id: NAP_ID }, { id: OVERDUE_ID }] })
    const { n } = await load()
    mode = 'hide'
    await n.rescheduleForLockScreen(true)
    expect(cancelled()).toEqual(expect.arrayContaining([NAP_ID, OVERDUE_ID]))
  })

  it('a stricter lock screen choice cancels a kept overdue reminder despite keep', async () => {
    ln.getPending.mockResolvedValue({ notifications: [{ id: OVERDUE_ID }] })
    const { n } = await load()
    await n.syncNapNotifications(true, [], [OVERDUE_ID])
    mode = 'hide'
    await n.rescheduleForLockScreen(true)
    expect(cancelled()).toContain(OVERDUE_ID)
  })

  it('a daily still in the shade is re-armed when reminders go off then on inside the window', async () => {
    const daily: NapAlert = { ...reminder(OVERDUE_ID), repeat: { hour: 9, minute: 0 } }
    // The plugin keeps a cancelled repeat's record in getPending while it is in the shade, until it is removed.
    let stored = true
    ln.getPending.mockImplementation(() => Promise.resolve({ notifications: stored ? [{ id: OVERDUE_ID }] : [] }))
    ln.removeDeliveredNotificationsById.mockImplementation(({ ids }: { ids: number[] }) => {
      if (ids.includes(OVERDUE_ID)) stored = false
      return Promise.resolve()
    })
    const { n } = await load()
    await n.syncNapNotifications(true, [daily], [OVERDUE_ID])
    await n.syncNapNotifications(false, [])
    await n.syncNapNotifications(true, [daily], [OVERDUE_ID])
    expect(lastIds()).toEqual([OVERDUE_ID])
    const dismissed = ln.removeDeliveredNotificationsById.mock.calls.flatMap(([arg]) => (arg as { ids: number[] }).ids)
    expect(dismissed.every((id) => id === OVERDUE_ID)).toBe(true)
  })

  it('in hide, a rescheduled reminder carries no reminder text, in extra or anywhere', async () => {    mode = 'hide'
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FUTURE_ID)], [OVERDUE_ID])
    const text = JSON.stringify(scheduledPayloads())
    expect(text).not.toContain(ALERT_TEXT)
    expect(text).not.toContain(BABY)
    expect(scheduledPayloads()[0].notifications[0].extra).toEqual({ lockScreen: 'hide' })
  })
})

describe('queue and retry', () => {
  it('a policy change cancels every previous alert and schedules all again', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1), alert(2)])
    ln.getPending.mockResolvedValue({ notifications: [{ id: 1 }, { id: 2 }, { id: 199 }, { id: 5001 }] })
    mode = 'off'
    await n.rescheduleForLockScreen(false)
    const cancelled = ln.cancel.mock.calls.at(-1)?.[0].notifications.map((x: { id: number }) => x.id)
    expect(cancelled).toEqual(expect.arrayContaining([1, 2]))
    expect(cancelled).not.toContain(199)
    expect(cancelled).not.toContain(5001)
    expect(lastIds()).toEqual([1, 2])
  })

  it('a failed schedule rejects and the retry schedules again', async () => {
    const { n } = await load()
    ln.schedule.mockRejectedValueOnce(new Error('boom'))
    await expect(n.syncNapNotifications(true, [alert(1)])).rejects.toThrow('boom')
    await n.syncNapNotifications(true, [alert(1)])
    expect(ln.schedule).toHaveBeenCalledTimes(2)
  })

  it('a failed cancel rejects and the retry runs again', async () => {
    const { n } = await load()
    ln.cancel.mockRejectedValueOnce(new Error('nope'))
    await expect(n.syncNapNotifications(true, [alert(1)])).rejects.toThrow('nope')
    await n.syncNapNotifications(true, [alert(1)])
    expect(lastIds()).toEqual([1])
  })

  it('a failed job does not block the next one, and two quick changes end with the latest', async () => {
    const { n } = await load()
    ln.schedule.mockRejectedValueOnce(new Error('boom'))
    const first = n.syncNapNotifications(true, [alert(1)])
    const second = n.syncNapNotifications(true, [alert(2)])
    await expect(first).rejects.toThrow()
    await second
    expect(lastIds()).toEqual([2])
  })

  it('switching back after a failure reschedules', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    mode = 'hide'
    ln.schedule.mockRejectedValueOnce(new Error('boom'))
    await expect(n.rescheduleForLockScreen(false)).rejects.toThrow()
    mode = 'show'
    await n.rescheduleForLockScreen(false)
    expect(scheduledPayloads().at(-1)?.notifications[0].extra).toEqual({ lockScreen: 'show' })
  })

  it('does not record when permission is not granted', async () => {
    const { n } = await load()
    ln.checkPermissions.mockResolvedValueOnce({ display: 'denied' })
    await n.syncNapNotifications(true, [alert(1)])
    await n.syncNapNotifications(true, [alert(1)])
    expect(lastIds()).toEqual([1])
  })

  it('cancel-all resets, so a reschedule afterwards restores nothing', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    await n.cancelAllNotifications()
    ln.schedule.mockClear()
    await n.rescheduleForLockScreen(false)
    expect(ln.schedule).not.toHaveBeenCalled()
  })

  it('a stricter choice clears delivered alerts even when rescheduling fails; a looser one does not', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    mode = 'off'
    ln.schedule.mockRejectedValueOnce(new Error('boom'))
    await expect(n.rescheduleForLockScreen(true)).rejects.toThrow('boom')
    expect(ln.removeAllDeliveredNotifications).toHaveBeenCalledTimes(1)
    mode = 'show'
    await n.rescheduleForLockScreen(false)
    expect(ln.removeAllDeliveredNotifications).toHaveBeenCalledTimes(1)
    expect(scheduledPayloads().at(-1)?.notifications[0].extra).toEqual({ lockScreen: 'show' })
  })

  it('show, denied hide, then show granted reschedules the cancelled alerts', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    mode = 'hide'
    ln.checkPermissions.mockResolvedValueOnce({ display: 'denied' })
    await n.rescheduleForLockScreen(true)
    mode = 'show'
    await n.rescheduleForLockScreen(false)
    expect(ln.schedule).toHaveBeenCalledTimes(2)
    expect(lastIds()).toEqual([1])
  })

  it('a failed clear of delivered alerts after a stricter choice is retried by the next sync', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    mode = 'off'
    ln.removeAllDeliveredNotifications.mockRejectedValueOnce(new Error('busy'))
    await expect(n.rescheduleForLockScreen(true)).rejects.toThrow('busy')
    await n.syncNapNotifications(true, [alert(1)])
    expect(ln.removeAllDeliveredNotifications).toHaveBeenCalledTimes(2)
    await n.syncNapNotifications(true, [alert(1)])
    expect(ln.removeAllDeliveredNotifications).toHaveBeenCalledTimes(2)
  })

  it('cancel-all while a sync is in flight leaves nothing recorded', async () => {
    const { n } = await load()
    let release = () => {}
    ln.schedule.mockImplementationOnce(() => new Promise<void>((resolve) => (release = resolve)))
    const inFlight = n.syncNapNotifications(true, [alert(1)])
    await vi.waitFor(() => expect(ln.schedule).toHaveBeenCalledTimes(1))
    const cancelled = n.cancelAllNotifications()
    release()
    await inFlight
    await cancelled
    await n.syncNapNotifications(true, [alert(1)])
    expect(ln.schedule).toHaveBeenCalledTimes(2)
  })

  it('a reschedule drops alerts whose time passed after the sync, and keeps the future ones', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { n } = await load()
      const now = Date.now()
      const soon = { ...alert(1), at: now + 1000 }
      const later = { ...alert(2), at: now + 3_600_000 }
      await n.syncNapNotifications(true, [soon, later])
      vi.setSystemTime(now + 5000)
      mode = 'hide'
      await n.rescheduleForLockScreen(true)
      expect(lastIds()).toEqual([2])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a stricter choice cancels pending one-offs before clearing delivered alerts; a looser one keeps them', async () => {
    const { n } = await load()
    await n.syncNapNotifications(true, [alert(1)])
    await n.notifyNow(`${BABY}: woke`, ALERT_TEXT)
    const nowId = lastIds()?.[0] ?? 0
    ln.getPending.mockResolvedValue({ notifications: [{ id: 1 }, { id: nowId }, { id: 199 }] })
    mode = 'hide'
    await n.rescheduleForLockScreen(true)
    const cancelled = ln.cancel.mock.calls.flatMap(([a]) => a.notifications.map((x: { id: number }) => x.id))
    expect(cancelled).toEqual(expect.arrayContaining([nowId, 199]))
    const oneOffCancel = ln.cancel.mock.calls.findIndex(([a]) => a.notifications.some((x: { id: number }) => x.id === nowId))
    expect(ln.cancel.mock.invocationCallOrder[oneOffCancel]).toBeLessThan(ln.removeAllDeliveredNotifications.mock.invocationCallOrder[0])
    ln.cancel.mockClear()
    mode = 'show'
    await n.rescheduleForLockScreen(false)
    const looser = ln.cancel.mock.calls.flatMap(([a]) => a.notifications.map((x: { id: number }) => x.id))
    expect(looser).not.toContain(nowId)
    expect(looser).not.toContain(199)
  })

  it('a repeating alert is scheduled on its weekday, hour and minute instead of a fixed time', async () => {
    const { n } = await load()
    const daily: NapAlert = { ...alert(1), kind: 'reminder', repeat: { hour: 8, minute: 30 } }
    const weekly: NapAlert = { ...alert(2), kind: 'reminder', repeat: { weekday: 2, hour: 7, minute: 5 } }
    await n.syncNapNotifications(true, [daily, weekly, alert(3)])
    const sent = scheduledPayloads().at(-1)?.notifications ?? []
    expect(sent[0].schedule).toEqual({ on: { hour: 8, minute: 30, second: 0 }, allowWhileIdle: true })
    expect(sent[1].schedule).toEqual({ on: { weekday: 2, hour: 7, minute: 5, second: 0 }, allowWhileIdle: true })
    expect(sent[2].schedule).toEqual({ at: new Date(alert(3).at), allowWhileIdle: true })
  })

  it('a repeating alert is not rescheduled when only its next time moves on', async () => {
    const { n } = await load()
    const daily: NapAlert = { ...alert(1), kind: 'reminder', repeat: { hour: 8, minute: 30 } }
    await n.syncNapNotifications(true, [daily])
    await n.syncNapNotifications(true, [{ ...daily, at: daily.at + 86_400_000 }])
    expect(ln.schedule).toHaveBeenCalledTimes(1)
    await n.syncNapNotifications(true, [{ ...daily, repeat: { hour: 9, minute: 0 } }])
    expect(ln.schedule).toHaveBeenCalledTimes(2)
  })

  it('a reschedule keeps a repeating alert whose next time has passed', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { n } = await load()
      const now = Date.now()
      const daily: NapAlert = { ...alert(1), at: now + 1000, kind: 'reminder', repeat: { hour: 8, minute: 30 } }
      await n.syncNapNotifications(true, [daily])
      ln.schedule.mockClear()
      vi.setSystemTime(now + 5000)
      mode = 'hide'
      await n.rescheduleForLockScreen(true)
      expect(lastIds()).toEqual([1])
    } finally {
      vi.useRealTimers()
    }
  })

  it('a notifyNow before the first sync survives it', async () => {
    const { n } = await load()
    await n.notifyNow('t', 'b')
    const nowId = lastIds()?.[0] ?? 0
    ln.getPending.mockResolvedValue({ notifications: [{ id: nowId }] })
    await n.syncNapNotifications(true, [alert(1)])
    const cancelled = ln.cancel.mock.calls.flatMap(([a]) => a.notifications.map((x: { id: number }) => x.id))
    expect(cancelled).not.toContain(nowId)
  })
})

describe('cancel paths for reminders', () => {
  const FIRST = 300_000
  const SECOND = 300_008
  const ORPHAN = 300_150
  const COURSE_DOSE_ID = 500_000
  const LAST_REMINDER_ID = 300_159
  const ONE_OFF_ID = 5001
  const LATER_MS = 60_000
  const reminder = (id: number, at = FUTURE + id): NapAlert => ({ id, at, title: `${BABY}: reminder`, body: ALERT_TEXT, kind: 'reminder' })
  const daily = (id: number, weekday?: number): NapAlert => ({ ...reminder(id), repeat: { weekday, hour: 9, minute: 0 } })
  const cancelled = () => ln.cancel.mock.calls.flatMap(([arg]) => (arg as { notifications: { id: number }[] }).notifications.map((x) => x.id))

  /** Like the plugin: schedule adds a record, cancel removes it, and a fired record stays until cancelled. */
  function pluginPending(initial: readonly number[]): void {
    const pending = new Set(initial)
    ln.getPending.mockImplementation(() => Promise.resolve({ notifications: [...pending].map((id) => ({ id })) }))
    ln.schedule.mockImplementation(({ notifications }: { notifications: { id: number }[] }) => {
      for (const { id } of notifications) pending.add(id)
      return Promise.resolve()
    })
    ln.cancel.mockImplementation(({ notifications }: { notifications: { id: number }[] }) => {
      for (const { id } of notifications) pending.delete(id)
      return Promise.resolve()
    })
  }

  it('disabling one reminder cancels its id; the reminders switch off cancels all', async () => {
    pluginPending([])
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FIRST), reminder(SECOND)])
    await n.syncNapNotifications(true, [reminder(SECOND)])
    expect(cancelled()).toContain(FIRST)
    expect(cancelled()).not.toContain(SECOND)
    await n.syncNapNotifications(false, [reminder(SECOND)])
    expect(cancelled()).toContain(SECOND)
  })

  it('deleting a reminder cancels its ids at once', async () => {
    pluginPending([])
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FIRST)])
    await n.cancelReminderIds([FIRST])
    expect(cancelled()).toContain(FIRST)
  })

  it('editing the time cancels and schedules the id again with the new time', async () => {
    pluginPending([])
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FIRST)])
    await n.syncNapNotifications(true, [reminder(FIRST, FUTURE + LATER_MS)])
    expect(cancelled()).toContain(FIRST)
    expect(lastIds()).toEqual([FIRST])
  })

  it('editing the days cancels the removed weekday ids and keeps the others', async () => {
    pluginPending([])
    const { n } = await load()
    await n.syncNapNotifications(true, [daily(FIRST, 2), daily(FIRST + 1, 3), daily(FIRST + 2, 4)])
    await n.syncNapNotifications(true, [daily(FIRST, 2)])
    expect(cancelled()).toEqual(expect.arrayContaining([FIRST + 1, FIRST + 2]))
    expect(cancelled()).not.toContain(FIRST)
  })

  it.each([ANDROID, IOS])('on %s the first sync cancels orphan pending reminder and course dose ids, but no one-off', async (platform) => {
    env.platform = platform
    pluginPending([FIRST, ORPHAN, LAST_REMINDER_ID, COURSE_DOSE_ID, ONE_OFF_ID])
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FIRST)])
    expect(cancelled()).toEqual(expect.arrayContaining([ORPHAN, LAST_REMINDER_ID, COURSE_DOSE_ID]))
    expect(cancelled()).not.toContain(ONE_OFF_ID)
    expect(lastIds()).toEqual([FIRST])
  })

  it('a lock screen change schedules the repeats again under the new choice', async () => {
    pluginPending([])
    const { n } = await load()
    await n.syncNapNotifications(true, [daily(FIRST)])
    mode = 'hide'
    await n.rescheduleForLockScreen(true)
    const last = scheduledPayloads().at(-1)?.notifications[0]
    expect(last?.id).toBe(FIRST)
    expect(last?.schedule.on).toBeDefined()
    expect(last?.body).not.toContain(ALERT_TEXT)
  })

  it('denied permission schedules nothing', async () => {
    pluginPending([])
    ln.checkPermissions.mockResolvedValue({ display: 'denied' })
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FIRST), daily(SECOND)])
    expect(ln.schedule).not.toHaveBeenCalled()
  })

  it('cancelAllNotifications (delete all data) clears every reminder id', async () => {
    pluginPending([])
    const { n } = await load()
    await n.syncNapNotifications(true, [reminder(FIRST), daily(SECOND)])
    await n.cancelAllNotifications()
    expect(cancelled()).toEqual(expect.arrayContaining([FIRST, SECOND]))
    expect((await ln.getPending()).notifications).toEqual([])
    expect(ln.removeAllDeliveredNotifications).toHaveBeenCalled()
  })
})
