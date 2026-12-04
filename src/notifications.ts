import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { APPT_ID_BASE, APPT_ID_COUNT } from './domain/appointmentAlerts'
import { ALL_ALERT_IDS, type NapAlert } from './domain/notifications'
import type { NotificationAccess } from './notifications.model'
import { diffAlertSchedule } from './state/alertPolicy'

const LEGACY_CANCEL_IDS = [...ALL_ALERT_IDS, ...Array.from({ length: APPT_ID_COUNT }, (_, i) => APPT_ID_BASE + i)]

const TEST_ID = 199
const NOW_ID_BASE = 5000
const ALERT_CHANNEL_ID = 'calendaby-alerts'
const webTimers: ReturnType<typeof setTimeout>[] = []
let lastScheduled: NapAlert[] = []
let cleanedLegacy = false
let channelReady = false

async function ensurePublicChannel(): Promise<void> {
  if (channelReady || !Capacitor.isNativePlatform()) return
  try {
    await LocalNotifications.createChannel({
      id: ALERT_CHANNEL_ID,
      name: 'Baby reminders & alerts',
      description: 'Predicted naps, feeds, diaper checks, and sleep alerts',
      importance: 4,
      visibility: 1,
    })
    channelReady = true
  } catch {
    // Web/older Android without channels ignores channel creation.
  }
}

function mapNativePermission(display: string): NotificationAccess {
  if (display === 'granted') return 'granted'
  if (display === 'denied') return 'denied'
  return 'prompt'
}

function clearWebTimers() {
  while (webTimers.length > 0) {
    const id = webTimers.pop()
    if (id !== undefined) clearTimeout(id)
  }
}

async function showWebNotification(title: string, body: string): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg?.showNotification) {
      await reg.showNotification(title, { body, icon: '/icon-192.png', badge: '/icon-192.png' })
      return
    }
  } catch {
    // Fall back to the page Notification constructor below.
  }
  new Notification(title, { body, icon: '/icon-192.png' })
}

export async function notificationAccess(): Promise<NotificationAccess> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { display } = await LocalNotifications.checkPermissions()
      return mapNativePermission(display)
    } catch {
      return 'unsupported'
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission === 'default' ? 'prompt' : Notification.permission
}

export async function requestNotificationAccess(): Promise<NotificationAccess> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { display } = await LocalNotifications.requestPermissions()
      return mapNativePermission(display)
    } catch {
      return 'unsupported'
    }
  }
  if (typeof Notification === 'undefined') return 'unsupported'
  const res = await Notification.requestPermission()
  return res === 'default' ? 'prompt' : res
}

async function syncNativeNotifications(
  enabled: boolean,
  desired: NapAlert[],
  diff: ReturnType<typeof diffAlertSchedule>,
): Promise<void> {
  try {
    const cancelIds = cleanedLegacy ? [...diff.toCancel] : [...new Set([...LEGACY_CANCEL_IDS, ...diff.toCancel])]
    if (cancelIds.length > 0) {
      await LocalNotifications.cancel({ notifications: cancelIds.map((id) => ({ id })) })
    }
    cleanedLegacy = true
    if (!enabled || diff.toSchedule.length === 0) {
      lastScheduled = desired
      return
    }
    const { display } = await LocalNotifications.checkPermissions()
    if (display !== 'granted') return
    await ensurePublicChannel()
    await LocalNotifications.schedule({
      notifications: diff.toSchedule.map((a) => ({
        id: a.id,
        title: a.title,
        body: a.body,
        channelId: ALERT_CHANNEL_ID,
        schedule: { at: new Date(a.at), allowWhileIdle: true },
        isExactNotification: false,
      })),
    })
    lastScheduled = desired
  } catch {
    // Ignore scheduling errors if notifications were revoked at OS level.
  }
}

function syncWebNotifications(enabled: boolean, desired: NapAlert[]): void {
  cleanedLegacy = true
  lastScheduled = desired
  if (!enabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const now = Date.now()
  for (const a of desired) {
    const delay = a.at - now
    if (delay > 0 && delay <= 12 * 3_600_000) {
      webTimers.push(setTimeout(() => void showWebNotification(a.title, a.body), delay))
    }
  }
}

export async function syncNapNotifications(enabled: boolean, alerts: NapAlert[]): Promise<void> {
  const desired = enabled ? alerts : []
  const diff = diffAlertSchedule(lastScheduled, desired)
  if (diff.unchanged && cleanedLegacy) return

  clearWebTimers()
  if (Capacitor.isNativePlatform()) {
    await syncNativeNotifications(enabled, desired, diff)
    return
  }
  syncWebNotifications(enabled, desired)
}

/** Every pending and delivered reminder, including ones from older app versions whose ids this one no longer knows. */
export async function cancelAllNotifications(): Promise<void> {
  clearWebTimers()
  lastScheduled = []
  cleanedLegacy = false
  if (!Capacitor.isNativePlatform()) return
  const { notifications } = await LocalNotifications.getPending()
  if (notifications.length > 0) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) })
  await LocalNotifications.removeAllDeliveredNotifications()
}

/** Shows one notification right away, for news that should not wait for a schedule. False when it could not be shown. */
export async function notifyNow(title: string, body: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { display } = await LocalNotifications.checkPermissions()
      if (display !== 'granted') return false
      await ensurePublicChannel()
      await LocalNotifications.schedule({
        notifications: [
          {
            // Outside the cancelled alert ids, so rescheduling the reminders never removes it.
            id: NOW_ID_BASE + (Date.now() % 100_000),
            title,
            body,
            channelId: ALERT_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
            isExactNotification: false,
            foreground: true,
          },
        ],
      })
      return true
    } catch (err) {
      console.warn('Could not show the notification', err)
      return false
    }
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false
  await showWebNotification(title, body)
  return true
}

export async function sendTestNotification(baby: string): Promise<boolean> {
  const access = await requestNotificationAccess()
  if (access !== 'granted') return false
  const title = `${baby}: smart reminders are on`
  const body = `Calendaby will alert you for ${baby}'s predicted naps, wake-ups, feeds, and diaper checks.`

  if (Capacitor.isNativePlatform()) {
    await ensurePublicChannel()
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_ID,
          title,
          body,
          channelId: ALERT_CHANNEL_ID,
          schedule: { at: new Date(Date.now() + 1000), allowWhileIdle: true },
          isExactNotification: false,
          foreground: true,
        },
      ],
    })
    return true
  }
  await showWebNotification(title, body)
  return true
}
