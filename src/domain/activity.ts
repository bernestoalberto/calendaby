import { MEASURE } from './trackerSync.model'
import type { ActivityDay, TrackerDay } from './activity.model.js'
import { eachDay } from './analytics.js'
import type { BabyEvent } from './events.js'
import type { TrackerDef } from './trackerStore.model.js'

/** Activity minutes for each of the last `days` days, oldest first. Pumping is not an activity. */
export function activityDays(events: BabyEvent[], days: number, now: number): ActivityDay[] {
  return eachDay(days, now, (day, next) => {
    const entry: ActivityDay = { day, byType: {}, totalMin: 0, sessions: 0 }
    for (const e of events) {
      if (e.kind !== 'activity' || e.at < day || e.at >= next) continue
      entry.byType[e.type] = (entry.byType[e.type] ?? 0) + (e.durationMin ?? 0)
      entry.totalMin += e.durationMin ?? 0
      entry.sessions++
    }
    return entry
  })
}

function summarizeMinutesDay(
  day: number,
  next: number,
  events: readonly BabyEvent[],
  tracker: Pick<TrackerDef, 'id' | 'unit'>,
): TrackerDay {
  let value = 0
  let count = 0
  for (const e of events) {
    if (e.kind !== 'activity' || e.type !== tracker.id || e.at < day || e.at >= next) continue
    value += e.durationMin ?? 0
    count++
  }
  return { day, value, count, unit: tracker.unit || 'min' }
}

function summarizeTrackDay(
  day: number,
  next: number,
  events: readonly BabyEvent[],
  tracker: Pick<TrackerDef, 'id' | 'measure' | 'unit'>,
): TrackerDay {
  let value = 0
  let count = 0
  let latestAt = -Infinity
  let unit = tracker.unit
  for (const e of events) {
    if (e.kind !== 'track' || e.trackerId !== tracker.id || e.at < day || e.at >= next) continue
    count++
    if (tracker.measure === MEASURE.count) value += e.value
    else if (tracker.measure === MEASURE.done) value = 1
    if (e.at >= latestAt) {
      latestAt = e.at
      if (tracker.measure === MEASURE.number) value = e.value
      if (e.unit !== undefined) unit = e.unit
    }
  }
  return { day, value, count, unit }
}

/** Per-day totals (minutes, count), done flag (0/1), or latest reading (number) for one tracker, oldest first. */
export function trackerDays(
  events: readonly BabyEvent[],
  tracker: Pick<TrackerDef, 'id' | 'measure' | 'unit'>,
  days: number,
  now: number,
): TrackerDay[] {
  const summarize =
    tracker.measure === MEASURE.minutes
      ? (day: number, next: number) => summarizeMinutesDay(day, next, events, tracker)
      : (day: number, next: number) => summarizeTrackDay(day, next, events, tracker)
  return eachDay(days, now, summarize)
}
