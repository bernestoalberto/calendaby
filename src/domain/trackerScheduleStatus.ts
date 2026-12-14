import { eventsForChild } from './children.js'
import type { BabyEvent } from './events.js'
import { matchOccurrences, MS_PER_MINUTE } from './trackerScheduleMatch.js'
import type { ClassifiedOccurrence, MatchConfig, OccurrenceStatus, ScheduleWindow, TrackerOccurrence } from './trackerSchedulePlan.model.js'

/** One ms after grace ends, because due includes the last grace instant. */
const AFTER_GRACE_MS = 1

const dueFrom = (o: TrackerOccurrence) => o.at
const missedFrom = (o: TrackerOccurrence, graceMs: number) => o.at + graceMs + AFTER_GRACE_MS

/** The instants an open (not done, not skipped) time changes status: upcoming to due, then due to missed. */
export function statusChangeInstants(occurrence: TrackerOccurrence, graceMs: number): readonly number[] {
  return [dueFrom(occurrence), missedFrom(occurrence, graceMs)]
}

/** Skipped wins, then done, then the clock: upcoming before the time, due until grace ends, missed after. */
function statusOf(occurrence: TrackerOccurrence, entryId: string | undefined, now: number, graceMs: number): OccurrenceStatus {
  if (occurrence.skipped) return 'skipped'
  if (entryId !== undefined) return 'done'
  if (now < dueFrom(occurrence)) return 'upcoming'
  return now < missedFrom(occurrence, graceMs) ? 'due' : 'missed'
}

/** The next instant after `now` when an open time changes status, or the window end (when the window rolls). */
export function nextStatusBoundary(classified: readonly ClassifiedOccurrence[], now: number, graceMin: number, windowEndMs: number): number {
  const graceMs = graceMin * MS_PER_MINUTE
  const instants = classified
    .filter((o) => o.status !== 'done' && o.status !== 'skipped')
    .flatMap((o) => statusChangeInstants(o, graceMs))
    .filter((at) => at > now)
  return Math.min(windowEndMs, ...instants)
}

/** Matches each child's times only against that child's entries (no childId means the default child). */
function matchPerChild(occurrences: readonly TrackerOccurrence[], events: readonly BabyEvent[], config: MatchConfig, window: ScheduleWindow) {
  const childIds = new Set(occurrences.map((o) => o.childId))
  return new Map(
    [...childIds].flatMap((childId) => [
      ...matchOccurrences(
        occurrences.filter((o) => o.childId === childId),
        eventsForChild(events, childId),
        config,
        window,
      ),
    ]),
  )
}

/**
 * The status of each scheduled time, in input order. No hysteresis: if the clock moves backward, statuses follow it.
 */
export function classifyOccurrences(
  occurrences: readonly TrackerOccurrence[],
  events: readonly BabyEvent[],
  now: number,
  config: MatchConfig,
  window: ScheduleWindow,
): ClassifiedOccurrence[] {
  const matches = matchPerChild(occurrences, events, config, window)
  const graceMs = config.graceMin * MS_PER_MINUTE
  return occurrences.map((o) => {
    const entryId = o.skipped ? undefined : matches.get(o.key)
    const status = statusOf(o, entryId, now, graceMs)
    return entryId === undefined ? { ...o, status } : { ...o, status, entryId }
  })
}
