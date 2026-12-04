import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { APPT_ID_BASE, APPT_ID_COUNT } from './domain/appointmentAlerts'
import { ALL_ALERT_IDS, type NapAlert } from './domain/notifications'
import { applyLockScreenPolicy, currentPolicy, samePolicy } from './notificationPrivacy'
import { isAndroidNative } from './platform'
import type { BuiltText, LockScreenPolicy, NotificationAccess, SyncRequest } from './notifications.model'
import { diffAlertSchedule } from './state/alertPolicy'

const LEGACY_CANCEL_IDS = [...ALL_ALERT_IDS, ...Array.from({ length: APPT_ID_COUNT }, (_, i) => APPT_ID_BASE + i)]

const TEST_ID = 199
const NOW_ID_BASE = 5000
/** notifyNow ids run from NOW_ID_BASE up to, not including, NOW_ID_BASE + NOW_ID_RANGE. */
const NOW_ID_RANGE = 100_000
const ONE_OFF_DELAY_MS = 1000
const ALERT_CHANNEL_ID = 'calendaby-alerts'
const webTimers: ReturnType<typeof setTimeout>[] = []

let queue: Promise<unknown> = Promise.resolve()
let appliedPolicy: LockScreenPolicy | undefined
let lastRequest: SyncRequest | undefined
let lastScheduled: NapAlert[] = []
let cleanedLegacy = false
let deliveredClearPending = false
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

/** Runs jobs one after another; a failed job rejects its own caller but never blocks the next one. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job)
  queue = run.catch(() => undefined)
  return run
}

/** Title and body, plus the lock screen tag when there is a policy (Android only). */
const textUnder = (title: string, body: string, policy: LockScreenPolicy | undefined): BuiltText =>
  policy ? applyLockScreenPolicy(title, body, policy) : { title, body }

/** What every native notification is made of. */
const nativeNotification = (id: number, text: BuiltText, at: number) => ({
  id,
  ...text,
  channelId: ALERT_CHANNEL_ID,
  schedule: { at: new Date(at), allowWhileIdle: true },
  isExactNotification: false,
})

/** A notifyNow or test notification may be waiting in the queue; a policy change must not cancel it. */
const keepOnPolicyChange = (id: number) => id === TEST_ID || (id >= NOW_ID_BASE && id < NOW_ID_BASE + NOW_ID_RANGE)

async function cancelIds(ids: Iterable<number>): Promise<void> {
  const unique = [...new Set(ids)]
  if (unique.length > 0) await LocalNotifications.cancel({ notifications: unique.map((id) => ({ id })) })
}

/** Every alert this or an older version may have scheduled, except one-off notifications still to show. */
async function everyScheduledAlertId(): Promise<number[]> {
  const { notifications } = await LocalNotifications.getPending()
  const ids = [...lastScheduled.map((a) => a.id), ...LEGACY_CANCEL_IDS, ...notifications.map(({ id }) => id)]
  return ids.filter((id) => !keepOnPolicyChange(id))
}

/** What a sync under the same policy cancels: the dropped alerts, plus the legacy ids on the first run. */
const staleAlertIds = (toCancel: Iterable<number>): number[] => (cleanedLegacy ? [...toCancel] : [...LEGACY_CANCEL_IDS, ...toCancel])

async function scheduleAlerts(alerts: readonly NapAlert[], policy: LockScreenPolicy | undefined): Promise<void> {
  await ensurePublicChannel()
  await LocalNotifications.schedule({
    notifications: alerts.map((a) => nativeNotification(a.id, textUnder(a.title, a.body, policy), a.at)),
  })
}

function forgetCancelled(policyChanged: boolean, toCancel: Iterable<number>): void {
  if (policyChanged) {
    lastScheduled = []
    appliedPolicy = undefined
    return
  }
  const gone = new Set(toCancel)
  lastScheduled = lastScheduled.filter((a) => !gone.has(a.id))
}

/** Clears delivered alerts after a stricter choice; the flag stays set until it succeeds, so every later sync retries. */
async function clearDeliveredIfPending(): Promise<void> {
  if (!deliveredClearPending) return
  await LocalNotifications.removeAllDeliveredNotifications()
  deliveredClearPending = false
}

/** A notifyNow or test notification still waiting keeps the text of the old choice; a stricter one cancels it. */
async function cancelPendingOneOffs(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending()
  await cancelIds(notifications.map(({ id }) => id).filter(keepOnPolicyChange))
}

/**
 * One queued sync job: after a stricter choice the pending one-offs are cancelled first, then the sync, then any pending
 * clear, which runs even when the sync failed. `request` is read when the job runs.
 */
function queueSync(request: () => SyncRequest | undefined, stricter = false): Promise<void> {
  return enqueue(async () => {
    try {
      if (stricter) await cancelPendingOneOffs()
      const current = request()
      if (current) await syncNativeNotifications(current.enabled, desiredAlerts(current))
    } finally {
      await clearDeliveredIfPending()
    }
  })
}

/** Forgets everything recorded, so nothing is restored or skipped afterwards. */
function resetRecorded(): void {
  lastScheduled = []
  cleanedLegacy = false
  appliedPolicy = undefined
  lastRequest = undefined
}

/**
 * The alerts a request wants scheduled: none while reminders are off. Read when the job runs, so an alert whose time
 * passed since the request (a replay after a policy change or a retry) is dropped rather than posted at once.
 */
const desiredAlerts = ({ enabled, alerts }: SyncRequest): NapAlert[] => {
  if (!enabled) return []
  const now = Date.now()
  return alerts.filter((a) => a.at > now)
}

/**
 * Brings the scheduled alerts in line with `desired` under the current policy. A policy change cancels everything and
 * schedules all again. State is recorded only on success; any failure forgets the applied policy and rejects.
 */
async function syncNativeNotifications(enabled: boolean, desired: NapAlert[]): Promise<void> {
  const android = isAndroidNative()
  const policy = android ? currentPolicy() : undefined
  if (android && !policy) return
  const policyChanged = android && !samePolicy(policy, appliedPolicy)
  const diff = diffAlertSchedule(policyChanged ? [] : lastScheduled, desired)
  if (diff.unchanged && cleanedLegacy && !policyChanged) return
  try {
    await cancelIds(policyChanged ? await everyScheduledAlertId() : staleAlertIds(diff.toCancel))
    cleanedLegacy = true
    // Record what the cancel removed before anything can stop this job, so the next sync schedules it again.
    forgetCancelled(policyChanged, diff.toCancel)
    if (enabled && diff.toSchedule.length > 0) {
      const { display } = await LocalNotifications.checkPermissions()
      if (display !== 'granted') return
      await scheduleAlerts(diff.toSchedule, policy)
    }
    lastScheduled = desired
    appliedPolicy = policy
  } catch (err) {
    appliedPolicy = undefined
    throw err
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

export function syncNapNotifications(enabled: boolean, alerts: NapAlert[]): Promise<void> {
  lastRequest = { enabled, alerts }
  const desired = desiredAlerts(lastRequest)
  if (!Capacitor.isNativePlatform()) {
    if (diffAlertSchedule(lastScheduled, desired).unchanged && cleanedLegacy) return Promise.resolve()
    clearWebTimers()
    syncWebNotifications(enabled, desired)
    return Promise.resolve()
  }
  // Each job reads the policy when it runs, so a later change of choice is never lost.
  const request = lastRequest
  return queueSync(() => request)
}

/**
 * After a lock screen choice: reschedules the last request under the new policy in one queued job. A stricter choice
 * also cancels pending one-offs and clears delivered alerts, even when rescheduling fails; a failed clear is retried by
 * every later sync.
 */
export function rescheduleForLockScreen(stricter: boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve()
  if (stricter) deliveredClearPending = true
  return queueSync(() => lastRequest, stricter)
}

/** Every pending and delivered reminder, including ones from older app versions whose ids this one no longer knows. */
export function cancelAllNotifications(): Promise<void> {
  clearWebTimers()
  resetRecorded()
  if (!Capacitor.isNativePlatform()) return Promise.resolve()
  return enqueue(async () => {
    // A sync queued earlier may have recorded alerts after the reset above.
    resetRecorded()
    const { notifications } = await LocalNotifications.getPending()
    await cancelIds(notifications.map(({ id }) => id))
    await LocalNotifications.removeAllDeliveredNotifications()
    deliveredClearPending = false
  })
}

/** Schedules one notification a second from now through the queue. False while Android has no policy bound. */
function scheduleOneOff(id: number, title: string, body: string): Promise<boolean> {
  return enqueue(async () => {
    const android = isAndroidNative()
    const policy = android ? currentPolicy() : undefined
    if (android && !policy) return false
    await ensurePublicChannel()
    await LocalNotifications.schedule({
      notifications: [{ ...nativeNotification(id, textUnder(title, body, policy), Date.now() + ONE_OFF_DELAY_MS), foreground: true }],
    })
    return true
  })
}

/** Shows one notification right away, for news that should not wait for a schedule. False when it could not be shown. */
export async function notifyNow(title: string, body: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      const { display } = await LocalNotifications.checkPermissions()
      if (display !== 'granted') return false
      // Outside the cancelled alert ids, so rescheduling the reminders never removes it.
      return await scheduleOneOff(NOW_ID_BASE + (Date.now() % NOW_ID_RANGE), title, body)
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

  if (Capacitor.isNativePlatform()) return scheduleOneOff(TEST_ID, title, body)
  await showWebNotification(title, body)
  return true
}
