import type { BabyEvent } from './events.js'
import type { MatchConfig, MatchSpan, ScheduleWindow, TrackerOccurrence } from './trackerSchedulePlan.model.js'

export const MS_PER_MINUTE = 60_000

/** An entry of this tracker: a track entry with its id, or a minutes activity whose type is the tracker id. */
export function isTrackerEntry(event: BabyEvent, trackerId: string): boolean {
  return (event.kind === 'track' && event.trackerId === trackerId) || (event.kind === 'activity' && event.type === trackerId)
}

const byTimeThenMinute = (a: TrackerOccurrence, b: TrackerOccurrence) => a.at - b.at || a.minute - b.minute || a.key.localeCompare(b.key)
const byTimeThenId = (a: BabyEvent, b: BabyEvent) => a.at - b.at || a.id.localeCompare(b.id)

/** One ms of gap between neighbouring spans, or none when the neighbour shares this instant. */
function gapMs(distinctInstant: boolean): number {
  if (distinctInstant) return 1
  return 0
}

/**
 * From grace minutes before the time (never at or before an earlier time) until just before the next time,
 * or the end of the planned window for the last one. A time sharing its instant with a neighbour (DST gap)
 * shares that instant instead of excluding it. Neighbouring spans may overlap by up to grace minutes (the later
 * time opens early); the earliest time is matched first, so it wins an entry in the overlap.
 */
function spanOf(chain: readonly TrackerOccurrence[], i: number, graceMs: number, window: ScheduleWindow): MatchSpan {
  const { at } = chain[i]
  const prev = chain[i - 1]
  const next = chain[i + 1]
  const afterPrev = prev ? prev.at + gapMs(prev.at < at) : Number.NEGATIVE_INFINITY
  const upper = next ? next.at - gapMs(next.at > at) : window.endMs - 1
  return { lower: Math.max(at - graceMs, afterPrev), upper }
}

function matchTracker(chain: readonly TrackerOccurrence[], candidates: readonly BabyEvent[], graceMs: number, window: ScheduleWindow) {
  const used = new Set<string>()
  const matches: [string, string][] = []
  chain.forEach((occurrence, i) => {
    if (occurrence.skipped) return
    const { lower, upper } = spanOf(chain, i, graceMs, window)
    const entry = candidates.find((e) => !used.has(e.id) && e.at >= lower && e.at <= upper)
    if (!entry) return
    used.add(entry.id)
    matches.push([occurrence.key, entry.id])
  })
  return matches
}

/**
 * Pairs each scheduled time with at most one entry of its tracker, earliest time first, each taking its earliest
 * free entry. Skipped times still bound their neighbours but take nothing. `events` must already be the active
 * child's; future-dated entries count. Returns occurrence key to entry id.
 */
export function matchOccurrences(
  occurrences: readonly TrackerOccurrence[],
  events: readonly BabyEvent[],
  config: MatchConfig,
  window: ScheduleWindow,
): Map<string, string> {
  const graceMs = config.graceMin * MS_PER_MINUTE
  const sorted = [...occurrences].sort(byTimeThenMinute)
  const sortedEvents = [...events].sort(byTimeThenId)
  const trackerIds = new Set(sorted.map((o) => o.trackerId))
  return new Map(
    [...trackerIds].flatMap((trackerId) =>
      matchTracker(
        sorted.filter((o) => o.trackerId === trackerId),
        sortedEvents.filter((e) => isTrackerEntry(e, trackerId)),
        graceMs,
        window,
      ),
    ),
  )
}
