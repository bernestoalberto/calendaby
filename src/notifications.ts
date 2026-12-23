import { Capacitor } from '@capacitor/core'
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics'
import { LocalNotifications, type Schedule } from '@capacitor/local-notifications'
import { APPT_ID_BASE, APPT_ID_COUNT, isVisitAlertId } from './domain/appointmentAlerts'
import { ALL_ALERT_IDS } from './domain/notifications'
import { isCourseAlertId } from './domain/medCourse'
import { REMINDER_ID_BASE, REMINDER_ID_MAX } from './domain/reminders'
import type { AlertRepeat, NapAlert } from './domain/notifications.model'
import type { AlertHaptic, AlertVibration } from './domain/trackerSync.model'
import { applyLockScreenPolicy, currentPolicy, samePolicy } from './notificationPrivacy'
import { isAndroidNative } from './platform'
import type { BuiltText, LockScreenPolicy, NotificationAccess, SyncRequest, WebAlertWatcher } from './notifications.model'
import { diffAlertSchedule, nativeAlertSignature } from './state/alertPolicy'

const LEGACY_CANCEL_IDS = [...ALL_ALERT_IDS, ...Array.from({ length: APPT_ID_COUNT }, (_, i) => APPT_ID_BASE + i)]

const TEST_ID = 199
const NOW_ID_BASE = 5000
/** notifyNow ids run from NOW_ID_BASE up to, not including, NOW_ID_BASE + NOW_ID_RANGE. */
const NOW_ID_RANGE = 100_000
const ONE_OFF_DELAY_MS = 1000
/** A repeating alert rings at the start of its minute. */
const REPEAT_SECOND = 0
const ALERT_CHANNEL_ID = 'calendaby-alerts'
/** On web only alerts within this window get a page timer; the state layer re-syncs to arm later ones. */
const WEB_ARM_WINDOW_MS = 12 * 3_600_000
const webTimers: ReturnType<typeof setTimeout>[] = []
const webWatchers = new Set<WebAlertWatcher>()

let queue: Promise<unknown> = Promise.resolve()
let appliedPolicy: LockScreenPolicy | undefined
let lastRequest: SyncRequest | undefined
let keptIds: ReadonlySet<number> = new Set()
/** Kept ids whose cancel or reschedule was skipped; cancelled as soon as they leave the keep set. */
const heldIds = new Set<number>()
let lastScheduled: NapAlert[] = []
/** Whether each scheduled reminder id repeats, kept apart from lastScheduled so a fired one-off held in keep is still known as one. */
const repeatsById = new Map<number, boolean>()
let cleanedLegacy = false
let deliveredClearPending = false
/** A visit cancel failed; the next sync tries again before it schedules anything. */
let visitCancelPending = false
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
      vibration: true,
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

const DEFAULT_CUSTOM_PATTERN = [200, 100, 200]
const MIN_HAPTIC_MS = 10
const MAX_HAPTIC_MS = 2000

/** Parses comma-separated millisecond durations (10–2000 ms, up to 10 items) for custom haptics/vibration. */
export function parseHapticPattern(raw?: string): number[] {
  if (!raw?.trim()) return DEFAULT_CUSTOM_PATTERN
  const nums = raw
    .split(',')
    .map((s) => Math.round(Number(s.trim())))
    .filter((n) => Number.isFinite(n) && n >= MIN_HAPTIC_MS && n <= MAX_HAPTIC_MS)
    .slice(0, 10)
  return nums.length > 0 ? nums : DEFAULT_CUSTOM_PATTERN
}

const VIBRATION_PATTERNS: Readonly<Record<AlertVibration, number[]>> = {
  pulse: [200, 100, 200],
  short: [150],
  long: [500, 150, 500],
  off: [],
}

/** Vibrates the device when the Vibration API is available (Android WebView / supported mobile browsers). */
export function vibratePhone(pattern: AlertVibration = 'pulse', customPattern?: string): void {
  if (pattern === 'off') return
  const ms = customPattern === undefined ? VIBRATION_PATTERNS[pattern] : parseHapticPattern(customPattern)
  if (ms.length === 0) return
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms)
  } catch {
    // Vibration is best-effort and may be blocked before user interaction.
  }
}

const pauseMs = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function playCustomHaptic(pattern: number[]): Promise<void> {
  const pairs: [number, number][] = []
  for (let i = 0; i < pattern.length; i += 2) {
    pairs.push([pattern[i], pattern[i + 1] ?? 0])
  }
  await pairs.reduce<Promise<void>>(
    (done, [buzz, wait]) =>
      done.then(async () => {
        await Haptics.vibrate({ duration: buzz })
        if (wait > 0) await pauseMs(wait)
      }),
    Promise.resolve(),
  )
}

const HAPTIC_ACTIONS: Readonly<Record<Exclude<AlertHaptic, 'off' | 'custom'>, () => Promise<void>>> = {
  success: () => Haptics.notification({ type: NotificationType.Success }),
  warning: () => Haptics.notification({ type: NotificationType.Warning }),
  heavy: () => Haptics.impact({ style: ImpactStyle.Heavy }),
  medium: () => Haptics.impact({ style: ImpactStyle.Medium }),
  light: () => Haptics.impact({ style: ImpactStyle.Light }),
}

/** Triggers native iOS/Android haptic feedback via @capacitor/haptics (no-op when 'off' or unsupported). */
export async function triggerHaptic(haptic: AlertHaptic = 'success', customPattern = ''): Promise<void> {
  if (haptic === 'off' || !Capacitor.isNativePlatform()) return
  try {
    if (haptic === 'custom') await playCustomHaptic(parseHapticPattern(customPattern))
    else await HAPTIC_ACTIONS[haptic]()
  } catch {
    // Haptics are best-effort on devices without a taptic/haptic engine.
  }
}

async function showWebNotification(title: string, body: string, vibrate: number[] = VIBRATION_PATTERNS.pulse): Promise<void> {
  if (vibrate.length > 0 && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(vibrate)
    } catch {
      // Vibration is best-effort.
    }
  }
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg?.showNotification) {
      await reg.showNotification(title, {
        body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        ...(vibrate.length > 0 ? { vibrate } : {}),
      } as NotificationOptions)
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

/** A repeat rings on its wall clock (weekday 1 = Sunday .. 7 = Saturday, the plugin's numbering); otherwise once at `at`. */
const nativeSchedule = (at: number, repeat?: AlertRepeat): Schedule =>
  repeat
    ? { on: { ...repeat, second: REPEAT_SECOND }, allowWhileIdle: true }
    : { at: new Date(at), allowWhileIdle: true }

/** What every native notification is made of. */
const nativeNotification = (id: number, text: BuiltText, at: number, repeat?: AlertRepeat) => ({
  id,
  ...text,
  channelId: ALERT_CHANNEL_ID,
  schedule: nativeSchedule(at, repeat),
  isExactNotification: false,
})

/** A notifyNow or test notification may be waiting in the queue; a policy change must not cancel it. */
const keepOnPolicyChange = (id: number) => id === TEST_ID || (id >= NOW_ID_BASE && id < NOW_ID_BASE + NOW_ID_RANGE)

const isReminderId = (id: number): boolean => id >= REMINDER_ID_BASE && id <= REMINDER_ID_MAX

/** A reminder id that may be a repeat: not one recorded as a one-off, whose delivered alert the parent may not have seen. */
const mayRepeat = (id: number): boolean =>
  isReminderId(id) && repeatsById.get(id) !== false

/**
 * Cancels `ids`. Plugin 8.3.1 keeps a cancelled repeat's record while it shows in the shade, and getPending() returns it,
 * so a cancelled reminder that may repeat is also removed from the shade, which forgets that record.
 */
async function cancelNow(ids: readonly number[]): Promise<void> {
  if (ids.length === 0) return
  await LocalNotifications.cancel({ notifications: ids.map((id) => ({ id })) })
  const repeats = ids.filter(mayRepeat)
  if (repeats.length > 0) await LocalNotifications.removeDeliveredNotificationsById({ ids: repeats })
}

/** Cancels `ids`, except an overdue reminder in the keep set: it may not have rung yet, so it is held, not done. */
async function cancelIds(ids: Iterable<number>): Promise<void> {
  const unique = [...new Set(ids)]
  for (const id of unique) if (keptIds.has(id)) heldIds.add(id)
  await cancelNow(unique.filter((id) => !keptIds.has(id)))
}

/** Held ids that left the keep set are cancelled now and forgotten, so a later sync can arm them again. */
async function releaseHeld(): Promise<boolean> {
  const released = [...heldIds].filter((id) => !keptIds.has(id))
  if (released.length === 0) return false
  await cancelNow(released)
  for (const id of released) heldIds.delete(id)
  const gone = new Set(released)
  lastScheduled = lastScheduled.filter((a) => !gone.has(a.id))
  return true
}

/**
 * With this plugin schedule() also cancels the alarm and dismisses a delivered one, so a kept id that still has a pending
 * record is held rather than scheduled again: today's ring may still be ahead.
 */
async function withoutHeldPending(alerts: readonly NapAlert[]): Promise<NapAlert[]> {
  if (!alerts.some((a) => keptIds.has(a.id))) return [...alerts]
  const { notifications } = await LocalNotifications.getPending()
  const pending = new Set(notifications.map(({ id }) => id))
  return alerts.filter((a) => {
    const hold = keptIds.has(a.id) && pending.has(a.id)
    if (hold) heldIds.add(a.id)
    return !hold
  })
}

/** Every alert this or an older version may have scheduled, except one-off notifications still to show. */
async function everyScheduledAlertId(): Promise<number[]> {
  const { notifications } = await LocalNotifications.getPending()
  const ids = [...lastScheduled.map((a) => a.id), ...LEGACY_CANCEL_IDS, ...notifications.map(({ id }) => id)]
  return ids.filter((id) => !keepOnPolicyChange(id))
}

/** Pending reminder and course dose ids this run did not schedule and no longer wants, such as ones left from before a restart. */
async function orphanAlertIds(desired: readonly NapAlert[]): Promise<number[]> {
  const wanted = new Set(desired.map((a) => a.id))
  const { notifications } = await LocalNotifications.getPending()
  return notifications.map(({ id }) => id).filter((id) => (isReminderId(id) || isCourseAlertId(id)) && !wanted.has(id))
}

/** What a sync under the same policy cancels: the dropped alerts, plus on the first run the legacy ids and orphan reminders. */
const staleAlertIds = async (toCancel: Iterable<number>, desired: readonly NapAlert[]): Promise<number[]> =>
  cleanedLegacy ? [...toCancel] : [...LEGACY_CANCEL_IDS, ...(await orphanAlertIds(desired)), ...toCancel]

async function scheduleAlerts(alerts: readonly NapAlert[], policy: LockScreenPolicy | undefined): Promise<void> {
  await ensurePublicChannel()
  await LocalNotifications.schedule({
    notifications: alerts.map((a) => nativeNotification(a.id, textUnder(a.title, a.body, policy), a.at, a.repeat)),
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

/** Fail closed: a stricter choice before any sync request cancels every pending alert; the first sync schedules them again. */
async function cancelEveryPending(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending()
  await cancelNow(notifications.map(({ id }) => id))
  lastScheduled = []
  appliedPolicy = undefined
}

/**
 * One queued sync job: after a stricter choice the pending one-offs are cancelled first, then the sync, then any pending
 * clear, which runs even when the sync failed. `request` is read when the job runs.
 */
function queueSync(request: () => SyncRequest | undefined, stricter = false): Promise<void> {
  return enqueue(async () => {
    try {
      if (visitCancelPending) await cancelNativeVisits()
      if (stricter) await cancelPendingOneOffs()
      const current = request()
      // A stricter choice must not leave an overdue reminder showing its full text, so it ignores the keep set.
      keptIds = new Set(current?.enabled && !stricter ? (current.keep ?? []) : [])
      if (current) await syncNativeNotifications(current.enabled, desiredAlerts(current, true))
      else if (stricter) await cancelEveryPending()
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
 * passed since the request (a replay after a policy change or a retry) is dropped rather than posted at once. On native a
 * repeating alert is kept: the system rings it by its wall-clock spec, not by `at`.
 */
const desiredAlerts = ({ enabled, alerts }: SyncRequest, native = false): NapAlert[] => {
  if (!enabled) return []
  const now = Date.now()
  return alerts.filter((a) => a.at > now || (native && a.repeat !== undefined))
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
  try {
    const released = await releaseHeld()
    const diff = diffAlertSchedule(policyChanged ? [] : lastScheduled, desired, nativeAlertSignature)
    if (diff.unchanged && cleanedLegacy && !policyChanged && !released) return
    await cancelIds(policyChanged ? await everyScheduledAlertId() : await staleAlertIds(diff.toCancel, desired))
    cleanedLegacy = true
    // Record what the cancel removed before anything can stop this job, so the next sync schedules it again.
    forgetCancelled(policyChanged, diff.toCancel)
    const toSchedule = await withoutHeldPending(diff.toSchedule)
    if (enabled && toSchedule.length > 0) {
      const { display } = await LocalNotifications.checkPermissions()
      if (display !== 'granted') return
      await scheduleAlerts(toSchedule, policy)
    }
    lastScheduled = desired
    for (const a of desired) repeatsById.set(a.id, a.repeat !== undefined)
    appliedPolicy = policy
  } catch (err) {
    appliedPolicy = undefined
    throw err
  }
}

/** The future alerts close enough for a page timer; the rest wait for a later re-sync. */
const withinWebWindow = (desired: readonly NapAlert[], now: number): NapAlert[] =>
  desired.filter((a) => a.at > now && a.at - now <= WEB_ARM_WINDOW_MS)

/** Shows a web alert, then tells the watchers so the state layer can build and arm the next ones. */
function fireWebAlert(alert: NapAlert): void {
  void showWebNotification(alert.title, alert.body)
  for (const watcher of webWatchers) watcher.fired()
}

/** Arms `armed` with page timers. `lastScheduled` holds only the armed alerts, so an alert entering the window re-arms. */
function syncWebNotifications(enabled: boolean, armed: NapAlert[]): void {
  clearWebTimers()
  cleanedLegacy = true
  lastScheduled = armed
  if (!enabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const now = Date.now()
  for (const a of armed) webTimers.push(setTimeout(() => fireWebAlert(a), a.at - now))
}

/** Web only: `watcher.fired` runs after an armed alert shows, `watcher.cancelled` after `cancelAllNotifications`. */
export function watchWebAlerts(watcher: WebAlertWatcher): () => void {
  webWatchers.add(watcher)
  return () => webWatchers.delete(watcher)
}

/** `keep`: overdue reminder ids within the grace window that no cancel may remove (see `recentReminderIds`). */
export function syncNapNotifications(enabled: boolean, alerts: NapAlert[], keep: readonly number[] = []): Promise<void> {
  lastRequest = { enabled, alerts, keep }
  const desired = desiredAlerts(lastRequest)
  if (!Capacitor.isNativePlatform()) {
    const armed = withinWebWindow(desired, Date.now())
    if (diffAlertSchedule(lastScheduled, armed).unchanged && cleanedLegacy) return Promise.resolve()
    syncWebNotifications(enabled, armed)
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

/**
 * Cancels reminder ids at once, ignoring the keep set, and forgets them; called on every reminder save or delete so an
 * edit inside the grace window can never ring the old text.
 */
export function cancelReminderIds(ids: readonly number[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return Promise.resolve()
  return enqueue(async () => {
    const gone = new Set(ids)
    keptIds = new Set([...keptIds].filter((id) => !gone.has(id)))
    // An explicit edit or delete may dismiss a delivered alert, so its kind is forgotten before the cancel.
    for (const id of gone) {
      heldIds.delete(id)
      repeatsById.delete(id)
    }
    try {
      await cancelNow([...gone])
    } catch (err) {
      // Still recorded as scheduled, and the next sync sweeps orphan reminders, so a deleted reminder cannot keep ringing.
      cleanedLegacy = false
      throw err
    }
    lastScheduled = lastScheduled.filter((a) => !gone.has(a.id))
  })
}

const withoutVisits = (alerts: readonly NapAlert[]): NapAlert[] => alerts.filter((a) => !isVisitAlertId(a.id))

/** Picked by id from what the phone holds, not from memory, which is empty after a restart. */
async function cancelPendingVisits(): Promise<void> {
  const { notifications } = await LocalNotifications.getPending()
  await cancelNow(notifications.map(({ id }) => id).filter(isVisitAlertId))
  lastScheduled = withoutVisits(lastScheduled)
}

async function clearDeliveredVisits(): Promise<void> {
  const { notifications } = await LocalNotifications.getDeliveredNotifications()
  const ids = notifications.map(({ id }) => id).filter(isVisitAlertId)
  if (ids.length > 0) await LocalNotifications.removeDeliveredNotificationsById({ ids })
}

/** One list that cannot be read does not keep the other's visits. A failure is logged and left for the next sync. */
async function cancelNativeVisits(): Promise<void> {
  const results = await Promise.allSettled([cancelPendingVisits(), clearDeliveredVisits()])
  const failures = results.filter((r) => r.status === 'rejected')
  visitCancelPending = failures.length > 0
  for (const { reason } of failures) console.warn('Could not cancel the visit alerts', reason)
}

/**
 * Removes the visit alerts of someone who signed out; feed, nap and reminder alerts stay. Never rejects: a failure is
 * logged and tried again by every sync until it works or the app closes.
 */
export async function cancelVisitAlerts(): Promise<void> {
  // Now, not in the queued job: a request made after this call belongs to the next account and is kept whole.
  if (lastRequest) lastRequest = { ...lastRequest, alerts: withoutVisits(lastRequest.alerts) }
  if (Capacitor.isNativePlatform()) await enqueue(cancelNativeVisits)
  else if (lastRequest) syncWebNotifications(lastRequest.enabled, withinWebWindow(desiredAlerts(lastRequest), Date.now()))
}

/** Every pending and delivered reminder, including ones from older app versions whose ids this one no longer knows. */
export function cancelAllNotifications(): Promise<void> {
  clearWebTimers()
  resetRecorded()
  if (!Capacitor.isNativePlatform()) {
    for (const watcher of webWatchers) watcher.cancelled()
    return Promise.resolve()
  }
  return enqueue(async () => {
    // A sync queued earlier may have recorded alerts after the reset above.
    resetRecorded()
    keptIds = new Set()
    heldIds.clear()
    repeatsById.clear()
    const { notifications } = await LocalNotifications.getPending()
    await cancelIds(notifications.map(({ id }) => id))
    await LocalNotifications.removeAllDeliveredNotifications()
    deliveredClearPending = false
    visitCancelPending = false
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
  vibratePhone()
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
