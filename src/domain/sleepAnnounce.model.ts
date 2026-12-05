import type { NotificationAccess } from '../notifications.model.js'
import type { SleepIssue } from './sleepIssues.js'

export interface SleepAnnounceInput {
  /** False until the reminders switch, notification access and feature switches have been read. */
  loaded: boolean
  problems: readonly SleepIssue[]
  /** Keys of the problems already announced. */
  announced: ReadonlySet<string>
  reminders: boolean
  access: NotificationAccess
  featureOn: boolean
}

export interface SleepAnnouncement {
  /** Every key announced so far. */
  announced: string[]
  /** The newest keys, to keep on the phone. */
  saved: string[]
  /** What to notify; undefined when notifications are off. */
  message: string | undefined
}

/** Where an announcement goes: the phone's saved keys, then the notification. */
export interface SleepAnnounceDelivery {
  save: (keys: string[]) => Promise<void>
  notify: (message: string) => Promise<unknown>
}
