import { parseIdList } from './idList.js'
import { DEFAULT_TRACKER_SCHEDULE_CONFIG } from './trackerSchedule.js'

/*
 * The phone-local skipped list of scheduled tracker occurrences, stored in the settings table under
 * `trackerScheduleSkipped` (TRACKER_SCHEDULE_SKIPPED_KEY; not synced, travels in a backup like the night-sleep
 * ledger). Its cap is `skippedLedgerSize` from parseTrackerScheduleConfig.
 */

const validCap = (cap: number) => (Number.isInteger(cap) && cap > 0 ? cap : DEFAULT_TRACKER_SCHEDULE_CONFIG.skippedLedgerSize)

/** The newest `cap` keys; a NaN, fractional or non-positive cap falls back to the default size instead of wiping or never trimming. */
const newest = (ledger: readonly string[], cap: number) => ledger.slice(Math.max(0, ledger.length - validCap(cap)))

/** Drops repeated ids, keeping each id's last (newest) position. */
const dedupeKeepingLast = (ids: readonly string[]) => ids.filter((id, i) => ids.lastIndexOf(id) === i)

/** Reads the stored skipped list; corrupt storage is empty, duplicates keep their newest place, and an over-cap list keeps only the newest `cap` keys. */
export function parseSkippedLedger(raw: string | undefined, cap: number): string[] {
  return newest(dedupeKeepingLast(parseIdList(raw)), cap)
}

/** Adds `key` as the newest skip (moving it if already there) and keeps at most `cap` keys. */
export function addSkipped(ledger: readonly string[], key: string, cap: number): string[] {
  return newest([...ledger.filter((k) => k !== key), key], cap)
}

/** The settings string for the ledger; capping is done by addSkipped and parseSkippedLedger, not here. */
export function serialiseSkippedLedger(ledger: readonly string[]): string {
  return JSON.stringify(ledger)
}
