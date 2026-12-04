import { isAndroidNative } from './platform'
import type { LockScreenChoice, LockScreenPolicy, LockScreenSource, PrivateNotificationText } from './notifications.model'

export const LOCK_SCREEN_SETTING_KEY = 'lockScreen'
const OFF_POLICY: LockScreenPolicy = { mode: 'off' }
const SHOW_POLICY: LockScreenPolicy = { mode: 'show' }

let bound: LockScreenSource | undefined

/** Called once the store is open, before any notification can be built. */
export function bindNotificationPrivacy(source: LockScreenSource): void {
  bound = source
}

export function unbindNotificationPrivacy(): void {
  bound = undefined
}

/**
 * The policy for the next Android notification, read synchronously. Undefined when unbound or the choice rows are
 * missing: then nothing may be scheduled. Fails closed: an unknown value, or hide without both texts, is off.
 */
export function currentPolicy(): LockScreenPolicy | undefined {
  const rows = bound?.lockScreenChoices() ?? []
  if (!bound || rows.length === 0) return undefined
  const chosen = bound.setting(LOCK_SCREEN_SETTING_KEY)
  const row = rows.find((r) => r.id === chosen)
  if (row?.id === 'show') return SHOW_POLICY
  if (row?.id === 'hide' && row.genericTitle && row.genericBody) {
    return { mode: 'hide', genericTitle: row.genericTitle, genericBody: row.genericBody }
  }
  return OFF_POLICY
}

/** In hide the alert's own text is replaced, so it appears nowhere in the payload. */
export function applyLockScreenPolicy(title: string, body: string, policy: LockScreenPolicy): PrivateNotificationText {
  if (policy.mode === 'hide') return { title: policy.genericTitle, body: policy.genericBody, extra: { lockScreen: 'hide' } }
  return { title, body, extra: { lockScreen: policy.mode } }
}

/** The choices the Profile shows: Android only, since iPhone and web keep their own lock screen rules. */
export function shownLockScreenChoices(source: LockScreenSource): LockScreenChoice[] {
  return isAndroidNative() ? source.lockScreenChoices() : []
}

/** Same policy, compared by value. */
export function samePolicy(a: LockScreenPolicy | undefined, b: LockScreenPolicy | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
