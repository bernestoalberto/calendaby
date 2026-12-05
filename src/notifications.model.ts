import { z } from 'zod'
import type { NapAlert } from './domain/notifications.model'

/** Whether this phone may show notifications; `unsupported` when it cannot at all. */
export type NotificationAccess = 'granted' | 'denied' | 'prompt' | 'unsupported'

/** One row of `lock_screen_choice`: how alerts appear on a locked Android phone. Sort order is strictness. */
export interface LockScreenChoice {
  id: string
  label: string
  hint: string
  sort: number
  /** Only the "hide" row has these; every alert then shows them instead of its own text. */
  genericTitle: string | null
  genericBody: string | null
}

/** The three lock screen modes the Android patch understands (extra.lockScreen). */
type LockScreenMode = 'show' | 'hide' | 'off'

/** What the privacy rule needs from the store: the per-phone setting and the cached choice rows. */
export interface LockScreenSource {
  setting(key: string): string | undefined
  lockScreenChoices(): LockScreenChoice[]
}

/** The rule every Android notification follows; hide always carries both generic texts. */
export type LockScreenPolicy = { mode: 'show' | 'off' } | { mode: 'hide'; genericTitle: string; genericBody: string }

/** Title, body and extra of one notification after the policy is applied. */
export interface PrivateNotificationText {
  title: string
  body: string
  extra: { lockScreen: LockScreenMode }
}

/** A notification's text; untagged outside Android. */
export type BuiltText = Pick<PrivateNotificationText, 'title' | 'body'> & Partial<Pick<PrivateNotificationText, 'extra'>>

/** The last reminder sync the app asked for, kept so a policy change can run it again. */
export interface SyncRequest {
  enabled: boolean
  alerts: NapAlert[]
  /** Ids of overdue reminders within the grace window; never cancelled while reminders are on. */
  keep?: readonly number[]
}

/** A `lock_screen_choice` row as SQLite returns it. */
export type LockScreenChoiceDbRow = {
  id: string
  label: string
  hint: string
  sort: number
  generic_title: string | null
  generic_body: string | null
}

/** Checks a stored row and turns it into a LockScreenChoice; a row that does not fit fails. */
export const LockScreenChoiceRowSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    hint: z.string(),
    sort: z.number().int(),
    generic_title: z.string().min(1).nullable(),
    generic_body: z.string().min(1).nullable(),
  })
  .transform(
    (r): LockScreenChoice => ({ id: r.id, label: r.label, hint: r.hint, sort: r.sort, genericTitle: r.generic_title, genericBody: r.generic_body }),
  )

/** Web only: told when an armed page alert fires and when every notification is cancelled. */
export interface WebAlertWatcher {
  readonly fired: () => void
  readonly cancelled: () => void
}
