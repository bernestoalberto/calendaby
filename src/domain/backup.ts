import { Capacitor } from '@capacitor/core'
import { z } from 'zod'
import { shareText } from '../share'
import { BabyEvent } from './events'
import type { BackupExportOutcome, BackupPayload } from './backup.model'

export const BACKUP_VERSION = 1

const EXCLUDED_SETTING_KEYS = new Set([
  'syncHousehold',
  'syncSeq',
  'syncRepullBuild',
  'syncRepullIds',
  'babyPhotoDirty',
])
const EXCLUDED_SETTING_PREFIXES = ['syncBase.']

const ReminderRepeatSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('once'), date: z.string().min(1) }),
  z.strictObject({ kind: z.literal('daily') }),
  z.strictObject({ kind: z.literal('weekdays'), days: z.array(z.number().int().min(1).max(7)) }),
])

const BackupReminderSchema = z.strictObject({
  slot: z.number().int().min(0),
  text: z.string().min(1),
  time: z.string().min(1),
  repeat: ReminderRepeatSchema,
  enabled: z.boolean(),
})

const BackupActivityTypeSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
})

const BackupVaccineTypeSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
})

export const BackupPayloadSchema = z.strictObject({
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.string().min(1),
  events: z.array(BabyEvent),
  settings: z.record(z.string(), z.string()),
  optionLists: z.record(z.string(), z.array(z.string())).optional().default({}),
  activityTypes: z.array(BackupActivityTypeSchema).optional().default([]),
  vaccineTypes: z.array(BackupVaccineTypeSchema).optional().default([]),
  reminders: z.array(BackupReminderSchema).optional().default([]),
})

/** Internal sync-cursor and dirty-state keys must not travel across devices in backups. */
export function isExcludedBackupSetting(key: string): boolean {
  if (EXCLUDED_SETTING_KEYS.has(key)) return true
  return EXCLUDED_SETTING_PREFIXES.some((prefix) => key.startsWith(prefix))
}

/** Parses and validates raw JSON text from a backup file. */
export function parseBackupJson(text: string): BackupPayload {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('That file is not valid JSON.')
  }
  const parsed = BackupPayloadSchema.safeParse(raw)
  if (!parsed.success) throw new Error('That file is not a valid Calendaby backup.')
  return parsed.data
}

/** Builds a safe filename such as `calendaby-backup-2026-12-07.json`. */
export function backupFilename(babyName: string, nowMs: number): string {
  const day = new Date(nowMs).toISOString().slice(0, 10)
  const slug = babyName
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, '-')
    .split('-')
    .filter(Boolean)
    .join('-')
  const label = slug && slug !== 'baby' ? `calendaby-${slug}` : 'calendaby-backup'
  return `${label}-${day}.json`
}

/** Saves the backup JSON as a file download on web, or opens the native share sheet on mobile. */
export async function exportBackupFile(
  payload: BackupPayload,
  babyName: string,
  nowMs: number,
): Promise<BackupExportOutcome> {
  const json = JSON.stringify(payload, null, 2)
  const filename = backupFilename(babyName, nowMs)
  if (Capacitor.isNativePlatform()) {
    return shareText(filename, json)
  }
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
  return 'downloaded'
}
