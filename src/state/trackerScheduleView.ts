import type { ClassifiedOccurrence } from '../domain/trackerSchedulePlan.model.js'
import { enumerateTrackerOccurrences, scheduleWindow } from '../domain/trackerSchedulePlan.js'
import { parseTrackerScheduleConfig, TRACKER_SCHEDULE_SETTING_KEYS, TRACKER_SCHEDULE_SKIPPED_KEY } from '../domain/trackerSchedule.js'
import type { TrackerScheduleConfig } from '../domain/trackerSchedule.model.js'
import { classifyOccurrences } from '../domain/trackerScheduleStatus.js'
import { addSkipped, parseSkippedLedger, serialiseSkippedLedger } from '../domain/trackerSkipped.js'
import type { SettingsPort, SkipOccurrence, TrackerScheduleInput } from './trackerScheduleView.model.js'

/** The active child's scheduled tracker times over the lookback window, each with its status. */
export function buildTrackerScheduleView(input: TrackerScheduleInput): ClassifiedOccurrence[] {
  const window = scheduleWindow(input.now, input.config)
  const occurrences = enumerateTrackerOccurrences(input.trackers, input.childId, window, new Set(input.skipped))
  return classifyOccurrences(occurrences, input.events, input.now, input.config, window)
}

/** The stored skipped list; corrupt or missing storage is empty. */
export function readSkipped(read: SettingsPort['read'], config: Pick<TrackerScheduleConfig, 'skippedLedgerSize'>): string[] {
  return parseSkippedLedger(read(TRACKER_SCHEDULE_SKIPPED_KEY), config.skippedLedgerSize)
}

/**
 * Adds one skip, reading the ledger fresh from storage so a stale copy never drops an earlier skip.
 * @throws when the settings write fails; nothing is returned then.
 */
export async function skipOccurrence(port: SettingsPort, key: string, config: Pick<TrackerScheduleConfig, 'skippedLedgerSize'>): Promise<string[]> {
  const next = addSkipped(readSkipped(port.read, config), key, config.skippedLedgerSize)
  await port.write(TRACKER_SCHEDULE_SKIPPED_KEY, serialiseSkippedLedger(next))
  return next
}

/** Runs skips one after another so two quick taps both land; a failed write rejects its own call only. */
export function createSkipQueue(port: SettingsPort, config: Pick<TrackerScheduleConfig, 'skippedLedgerSize'>): SkipOccurrence {
  let tail: Promise<unknown> = Promise.resolve()
  return (key) => {
    const run = tail.then(() => skipOccurrence(port, key, config))
    // The stored tail swallows the failure so the next skip still runs; the caller still sees the rejection.
    tail = run.catch(() => undefined)
    return run
  }
}

const SETTING_KEYS = Object.values(TRACKER_SCHEDULE_SETTING_KEYS)

/** The raw config strings as one string, read from the settings cache each render; a changed value is a new memo key. */
export function scheduleSettingKey(read: SettingsPort['read']): string {
  return JSON.stringify(SETTING_KEYS.map((key) => read(key) ?? null))
}

/** The config from a scheduleSettingKey string; anything unreadable falls back to the defaults. */
export function configFromSettingKey(settingKey: string): TrackerScheduleConfig {
  const values: unknown = JSON.parse(settingKey)
  const at = (i: number) => (Array.isArray(values) && typeof values[i] === 'string' ? values[i] : undefined)
  return parseTrackerScheduleConfig((key) => at(SETTING_KEYS.indexOf(key)))
}