import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NapAlert } from './domain/notifications'
import type { LockScreenChoice, LockScreenSource } from './notifications.model'

const ln = vi.hoisted(() => ({
  checkPermissions: vi.fn(),
  requestPermissions: vi.fn(),
  createChannel: vi.fn(),
  cancel: vi.fn(),
  schedule: vi.fn(),
  getPending: vi.fn(),
  removeAllDeliveredNotifications: vi.fn(),
}))
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android' } }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: ln }))

const ROWS: LockScreenChoice[] = [
  { id: 'show', label: 'Show', hint: '', sort: 0, genericTitle: null, genericBody: null },
  { id: 'hide', label: 'Hide', hint: '', sort: 1, genericTitle: 'Calendaby', genericBody: 'You have a reminder' },
  { id: 'off', label: 'Off', hint: '', sort: 2, genericTitle: null, genericBody: null },
]
const BABY = 'Mia'
const ALERT_TEXT = 'nap window opens'
const FUTURE = Date.now() + 3_600_000
const alert = (id: number): NapAlert => ({ id, at: FUTURE + id, title: `${BABY}: nap`, body: ALERT_TEXT }) as NapAlert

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

const scheduledPayloads = () => ln.schedule.mock.calls.map(([arg]) => arg as { notifications: { id: number; title: string; body: string; extra: unknown }[] })
const lastIds = () => scheduledPayloads().at(-1)?.notifications.map((x) => x.id)

beforeEach(() => {
  mode = 'show'
  for (const f of Object.values(ln)) f.mockReset()
  ln.checkPermissions.mockResolvedValue({ display: 'granted' })
  ln.requestPermissions.mockResolvedValue({ display: 'granted' })
  ln.createChannel.mockResolvedValue(undefined)
  ln.cancel.mockResolvedValue(undefined)
  ln.schedule.mockResolvedValue(undefined)
  ln.getPending.mockResolvedValue({ notifications: [] })
  ln.removeAllDeliveredNotifications.mockResolvedValue(undefined)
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
