import type { ActivityType } from './activities'
import type { BabyEvent } from './events'
import type { Reminder } from './reminders.model'
import type { VaccineType } from './vaccines'

/** Versioned JSON backup of a device's Calendaby data. */
export interface BackupPayload {
  version: 1
  exportedAt: string
  events: BabyEvent[]
  settings: Record<string, string>
  optionLists: Record<string, string[]>
  activityTypes: ActivityType[]
  vaccineTypes: VaccineType[]
  reminders: Reminder[]
}

/** Summary returned after restoring a backup file. */
export interface BackupImportResult {
  addedEvents: number
  skippedEvents: number
  restoredSettings: number
}

/** Result of saving/sharing a backup file on the current platform. */
export type BackupExportOutcome = 'downloaded' | 'shared' | 'cancelled' | 'copied'
