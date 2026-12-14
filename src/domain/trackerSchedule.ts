import { z } from 'zod'
import { boundedInt } from './timingConfig.js'
import type { TrackerSchedule, TrackerScheduleConfig } from './trackerSchedule.model.js'

/** Hard ceiling on times per schedule; the stored config may lower it, never raise it. */
const TRACKER_SCHEDULE_TIMES_LIMIT = 8
const PART_SEPARATOR = ';'
const TIME_SEPARATOR = ','
const DAILY_CODE = 'd'
const WEEKLY_CODE = 'w'
const TRACK_ON = 'on'
const TRACK_OFF = 'off'
const MINUTES_PER_HOUR = 60
const HOURS_PER_DAY = 24
/** 2100-01-01 UTC: anything later is not a real Track-on moment. */
const SINCE_MAX_MS = 4_102_444_800_000
const CADENCE_PATTERN = /^(d|w[0-6]{1,7})$/
const TIME_PATTERN = /^([01]\d|2[0-3])([0-5]\d)$/
const SINCE_PATTERN = /^\d{1,13}$/
const MAX_TIMES_MIN = 1
const GRACE_MIN_MIN = 0
const GRACE_MIN_MAX = 240
const LOOKBACK_DAYS_MIN = 1
const LOOKBACK_DAYS_MAX = 7
const MAX_PENDING_MIN = 1
const MAX_PENDING_MAX = 60
const SKIPPED_LEDGER_MIN = 20
const SKIPPED_LEDGER_MAX = 1000
const DEFAULT_GRACE_MIN = 60
const DEFAULT_LOOKBACK_DAYS = 3
const DEFAULT_MAX_PENDING = 48
const DEFAULT_SKIPPED_LEDGER = 200

export const NO_TRACKER_SCHEDULE: TrackerSchedule = { cadence: 'none', weekdays: [], times: [], track: false, since: 0 }

export const DEFAULT_TRACKER_SCHEDULE_CONFIG: TrackerScheduleConfig = {
  maxTimes: TRACKER_SCHEDULE_TIMES_LIMIT,
  graceMin: DEFAULT_GRACE_MIN,
  lookbackDays: DEFAULT_LOOKBACK_DAYS,
  maxPendingNotifications: DEFAULT_MAX_PENDING,
  skippedLedgerSize: DEFAULT_SKIPPED_LEDGER,
}

/** Settings keys for each config value; seed `trackerSchedule-v1` plants them. */
export const TRACKER_SCHEDULE_SETTING_KEYS: Record<keyof TrackerScheduleConfig, string> = {
  maxTimes: 'trackerScheduleMaxTimes',
  graceMin: 'trackerScheduleGraceMin',
  lookbackDays: 'trackerScheduleLookbackDays',
  maxPendingNotifications: 'trackerScheduleMaxPending',
  skippedLedgerSize: 'trackerScheduleSkippedLedger',
}

/**
 * Settings key for the phone-local skipped list. Kept out of TRACKER_SCHEDULE_SETTING_KEYS on purpose: that map is
 * seeded, and the skipped list is runtime state. Not synced; it travels in a backup like the night-sleep ledger.
 */
export const TRACKER_SCHEDULE_SKIPPED_KEY = 'trackerScheduleSkipped'

const strictlyAscending = (values: readonly number[]) => values.every((v, i) => i === 0 || v > values[i - 1])

const TrackerScheduleString = z
  .string()
  .transform((raw) => raw.split(PART_SEPARATOR))
  .pipe(
    z.tuple([
      z.string().regex(CADENCE_PATTERN),
      z.enum([TRACK_ON, TRACK_OFF]),
      z.string().regex(SINCE_PATTERN).transform(Number).pipe(z.number().int().min(0).max(SINCE_MAX_MS)),
      z
        .string()
        .transform((times) => times.split(TIME_SEPARATOR))
        .pipe(z.array(z.string().regex(TIME_PATTERN)).min(1).max(TRACKER_SCHEDULE_TIMES_LIMIT)),
    ]),
  )
  .transform(([cadence, track, since, times]): TrackerSchedule => ({
    cadence: cadence === DAILY_CODE ? 'daily' : 'weekly',
    weekdays: cadence === DAILY_CODE ? [] : Array.from(cadence.slice(WEEKLY_CODE.length), Number),
    times: times.map((t) => Number(t.slice(0, 2)) * MINUTES_PER_HOUR + Number(t.slice(2))),
    track: track === TRACK_ON,
    since,
  }))
  .refine((s) => strictlyAscending(s.weekdays) && strictlyAscending(s.times) && (!s.track || s.since > 0))

/** Reads the synced `schedule` field; empty, junk or anything out of bounds is "no schedule" with Track off. */
export function parseTrackerSchedule(raw: string): TrackerSchedule {
  const parsed = TrackerScheduleString.safeParse(raw)
  return parsed.success ? parsed.data : NO_TRACKER_SCHEDULE
}

/** True when `raw` is a readable schedule string (callers handle the empty string); never depends on object identity. */
export function isValidTrackerScheduleString(raw: string): boolean {
  return TrackerScheduleString.safeParse(raw).success
}

/** Minutes after midnight as a fixed-width HHMM. */
export const hhmm = (minutes: number): string =>
  `${String(Math.floor(minutes / MINUTES_PER_HOUR) % HOURS_PER_DAY).padStart(2, '0')}${String(minutes % MINUTES_PER_HOUR).padStart(2, '0')}`

const sameNumbers = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((v, i) => v === b[i])

const sameSchedule = (a: TrackerSchedule, b: TrackerSchedule) =>
  a.cadence === b.cadence && a.track === b.track && a.since === b.since && sameNumbers(a.weekdays, b.weekdays) && sameNumbers(a.times, b.times)

/**
 * The compact string for the `schedule` field, e.g. `w135;on;1765000000000;0800,1230`; cadence `none` is the empty string.
 * @throws {RangeError} when the schedule would not read back as itself (weekly with no days, unsorted, duplicate or
 * out-of-day times, more than 8 times, Track on without `since`); the schedule UI guards against these before saving.
 */
export function serialiseTrackerSchedule(schedule: TrackerSchedule): string {
  if (schedule.cadence === 'none') return ''
  const cadence = schedule.cadence === 'daily' ? DAILY_CODE : `${WEEKLY_CODE}${schedule.weekdays.join('')}`
  const raw = [cadence, schedule.track ? TRACK_ON : TRACK_OFF, String(schedule.since), schedule.times.map(hhmm).join(TIME_SEPARATOR)].join(PART_SEPARATOR)
  if (!sameSchedule(parseTrackerSchedule(raw), schedule)) throw new RangeError('Tracker schedule is out of bounds')
  return raw
}

/** Turns Track on or off; `since` is re-stamped only when Track goes from off to on. */
export function setTrackerScheduleTrack(schedule: TrackerSchedule, track: boolean, now: number): TrackerSchedule {
  const since = track && !schedule.track ? now : schedule.since
  return { ...schedule, track, since }
}

/**
 * Reads the scheduled tracker limits; a missing or out-of-range value falls back to the default.
 * `maxTimes` is advisory: the schedule UI enforces it, while parsing and sync validation only enforce the hard
 * TRACKER_SCHEDULE_TIMES_LIMIT, so a stale phone can still send more times than a lowered cap.
 */
export function parseTrackerScheduleConfig(read: (key: string) => string | undefined): TrackerScheduleConfig {
  const keys = TRACKER_SCHEDULE_SETTING_KEYS
  const defaults = DEFAULT_TRACKER_SCHEDULE_CONFIG
  return {
    maxTimes: boundedInt(read(keys.maxTimes), MAX_TIMES_MIN, TRACKER_SCHEDULE_TIMES_LIMIT, defaults.maxTimes),
    graceMin: boundedInt(read(keys.graceMin), GRACE_MIN_MIN, GRACE_MIN_MAX, defaults.graceMin),
    lookbackDays: boundedInt(read(keys.lookbackDays), LOOKBACK_DAYS_MIN, LOOKBACK_DAYS_MAX, defaults.lookbackDays),
    maxPendingNotifications: boundedInt(read(keys.maxPendingNotifications), MAX_PENDING_MIN, MAX_PENDING_MAX, defaults.maxPendingNotifications),
    skippedLedgerSize: boundedInt(read(keys.skippedLedgerSize), SKIPPED_LEDGER_MIN, SKIPPED_LEDGER_MAX, defaults.skippedLedgerSize),
  }
}
