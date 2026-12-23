import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NapAlert } from '../domain/notifications.model'
import { cancelAllNotifications, cancelVisitAlerts, syncNapNotifications, watchWebAlerts } from '../notifications'
import { WEB_REARM_INTERVAL_MS, startWebRearm } from './alerts'

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false, getPlatform: () => 'web' } }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {} }))

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const START = Date.UTC(2026, 11, 4, 8, 0, 0)
const DAILY_ID = 3001
const LATER_ID = 3002

const shown: string[] = []

class FakeNotification {
  static readonly permission = 'granted'
  constructor(title: string) {
    shown.push(title)
  }
}

const alertAt = (id: number, title: string, at: number): NapAlert => ({ id, title, body: title, at, kind: 'reminder' })

/** A daily 9:00 reminder: its next occurrence after `now`, as the domain builds it. */
const nextDaily = (now: number): NapAlert => {
  const first = START + HOUR_MS
  const days = Math.max(0, Math.ceil((now + 1 - first) / DAY_MS))
  return alertAt(DAILY_ID, 'Vitamin D', first + days * DAY_MS)
}

describe('web alerts are re-armed by the state layer', () => {
  let stop: () => void = () => undefined

  beforeEach(async () => {
    shown.length = 0
    vi.useFakeTimers()
    vi.setSystemTime(START)
    vi.stubGlobal('Notification', FakeNotification)
    vi.stubGlobal('navigator', {})
    await cancelAllNotifications()
  })

  afterEach(() => {
    stop()
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  const resyncWith = (build: (now: number) => NapAlert[]) => () => void syncNapNotifications(true, build(Date.now()))

  it('fires a daily reminder again on day 2', async () => {
    const resync = resyncWith((now) => [nextDaily(now)])
    resync()
    stop = startWebRearm({ resync, watch: watchWebAlerts })
    await vi.advanceTimersByTimeAsync(HOUR_MS)
    expect(shown).toEqual(['Vitamin D'])
    await vi.advanceTimersByTimeAsync(DAY_MS)
    expect(shown).toEqual(['Vitamin D', 'Vitamin D'])
  })

  it('arms an alert 13 h away once it comes within reach', async () => {
    const later = alertAt(LATER_ID, 'Checkup', START + 13 * HOUR_MS)
    const resync = resyncWith(() => [later])
    resync()
    stop = startWebRearm({ resync, watch: watchWebAlerts })
    await vi.advanceTimersByTimeAsync(13 * HOUR_MS)
    expect(shown).toEqual(['Checkup'])
  })

  it('does not fire twice when a periodic re-sync lands just around the alert', async () => {
    const at = START + WEB_REARM_INTERVAL_MS
    const resync = resyncWith(() => [alertAt(LATER_ID, 'Feed', at)])
    resync()
    stop = startWebRearm({ resync, watch: watchWebAlerts })
    await vi.advanceTimersByTimeAsync(WEB_REARM_INTERVAL_MS - 1)
    resync()
    await vi.advanceTimersByTimeAsync(2)
    resync()
    await vi.advanceTimersByTimeAsync(WEB_REARM_INTERVAL_MS)
    expect(shown).toEqual(['Feed'])
  })

  it('stops re-arming after every notification is cancelled', async () => {
    const resync = vi.fn(resyncWith((now) => [nextDaily(now)]))
    stop = startWebRearm({ resync, watch: watchWebAlerts })
    await cancelAllNotifications()
    await vi.advanceTimersByTimeAsync(2 * DAY_MS)
    expect(resync).not.toHaveBeenCalled()
    expect(shown).toEqual([])
  })

  it('cancelling the visit alerts leaves the other timers running', async () => {
    const at = START + HOUR_MS
    await syncNapNotifications(true, [alertAt(200_000, 'Checkup', at), alertAt(LATER_ID, 'Feed', at)])
    await cancelVisitAlerts()
    await vi.advanceTimersByTimeAsync(HOUR_MS)
    expect(shown).toEqual(['Feed'])
  })

  it('stops re-arming when stopped (unmount)', async () => {
    const resync = vi.fn()
    startWebRearm({ resync, watch: watchWebAlerts })()
    await vi.advanceTimersByTimeAsync(2 * WEB_REARM_INTERVAL_MS)
    expect(resync).not.toHaveBeenCalled()
  })

  it('skips re-arming when the alerts did not change', async () => {
    const alert = alertAt(LATER_ID, 'Nap', START + 2 * HOUR_MS)
    await syncNapNotifications(true, [alert])
    const timers = vi.getTimerCount()
    await syncNapNotifications(true, [alert])
    expect(vi.getTimerCount()).toBe(timers)
  })
})
