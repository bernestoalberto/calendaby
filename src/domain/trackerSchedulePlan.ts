import { dayKey } from './dayKey.js'
import { hhmm, parseTrackerSchedule } from './trackerSchedule.js'
import type { TrackerSchedule, TrackerScheduleConfig } from './trackerSchedule.model.js'
import type { PlanContext, ScheduleWindow, TrackerOccurrence } from './trackerSchedulePlan.model.js'
import type { TrackerDef } from './trackerStore.model.js'

const KEY_SEPARATOR = ':'
const KEY_TIME_SEPARATOR = '-'
const MINUTES_PER_HOUR = 60
const ACTIVE_STATE: TrackerDef['state'] = 'active'

/** `trackerId:childId:YYYY-MM-DD-HHMM`; the day and time part is fixed width, so keys decompose uniquely. */
export function occurrenceKey(trackerId: string, childId: string, day: Date, minute: number): string {
  return [trackerId, childId, `${dayKey(day)}${KEY_TIME_SEPARATOR}${hhmm(minute)}`].join(KEY_SEPARATOR)
}

const localMidnight = (ms: number) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d
}

const addDays = (day: Date, days: number) => {
  const next = new Date(day)
  next.setDate(next.getDate() + days)
  return next
}

/** Local midnight `lookbackDays` calendar days back to the next local midnight, stepping with setDate so DST is safe. */
export function scheduleWindow(now: number, config: Pick<TrackerScheduleConfig, 'lookbackDays'>): ScheduleWindow {
  const today = localMidnight(now)
  return { startMs: addDays(today, -config.lookbackDays).getTime(), endMs: addDays(today, 1).getTime() }
}

/** Local midnights of each day in the window. */
function dayStarts(window: ScheduleWindow): Date[] {
  const days: Date[] = []
  for (let day = new Date(window.startMs); day.getTime() < window.endMs; day = addDays(day, 1)) days.push(day)
  return days
}

const occursOnDay = (schedule: TrackerSchedule, day: Date) => schedule.cadence === 'daily' || schedule.weekdays.includes(day.getDay())

const isPlannableTracker = (tracker: TrackerDef, schedule: TrackerSchedule) =>
  tracker.state === ACTIVE_STATE && schedule.cadence !== 'none' && schedule.track

const withinWindow = (at: number, window: ScheduleWindow, since: number) => at >= window.startMs && at < window.endMs && at >= since

const atMinute = (day: Date, minute: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minute / MINUTES_PER_HOUR), minute % MINUTES_PER_HOUR).getTime()

function occurrencesOnDay(tracker: TrackerDef, schedule: TrackerSchedule, day: Date, ctx: PlanContext): TrackerOccurrence[] {
  if (!occursOnDay(schedule, day)) return []
  return schedule.times
    .map((minute) => ({ minute, at: atMinute(day, minute), key: occurrenceKey(tracker.id, ctx.childId, day, minute) }))
    .filter(({ at }) => withinWindow(at, ctx.window, schedule.since))
    .map(({ minute, at, key }) => ({ key, trackerId: tracker.id, childId: ctx.childId, at, minute, skipped: ctx.skipped.has(key) }))
}

const byTime = (a: TrackerOccurrence, b: TrackerOccurrence) =>
  a.at - b.at || a.trackerId.localeCompare(b.trackerId) || a.minute - b.minute

/**
 * Every scheduled time of every active, tracked tracker for the active child inside the window, never before the
 * tracker's own `since`; sorted by time, then tracker, then nominal minute. Occurrences in `skipped` are marked.
 */
export function enumerateTrackerOccurrences(
  trackers: readonly TrackerDef[],
  childId: string,
  window: ScheduleWindow,
  skipped: ReadonlySet<string>,
): TrackerOccurrence[] {
  const ctx: PlanContext = { childId, window, skipped }
  const days = dayStarts(window)
  return trackers
    .map((tracker) => ({ tracker, schedule: parseTrackerSchedule(tracker.schedule) }))
    .filter(({ tracker, schedule }) => isPlannableTracker(tracker, schedule))
    .flatMap(({ tracker, schedule }) => days.flatMap((day) => occurrencesOnDay(tracker, schedule, day, ctx)))
    .sort(byTime)
}
