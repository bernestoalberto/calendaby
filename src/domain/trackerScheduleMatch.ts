import type { BabyEvent } from './events.js'
import type { MatchConfig, MatchSpan, ScheduleWindow, TrackerOccurrence } from './trackerSchedulePlan.model.js'

export const MS_PER_MINUTE = 60_000

/** An entry may be stamped this far ahead of `now` (a clock a little fast) and still count; further ahead is a mistyped date. */
export const FUTURE_ENTRY_TOLERANCE_MIN = 5

/** The tracker an entry belongs to: a track entry's id, or a minutes activity's type; other events belong to none. */
function entryTrackerId(event: BabyEvent): string | undefined {
  if (event.kind === 'track') return event.trackerId
  if (event.kind === 'activity') return event.type
  return undefined
}

/** An entry of this tracker: a track entry with its id, or a minutes activity whose type is the tracker id. */
export function isTrackerEntry(event: BabyEvent, trackerId: string): boolean {
  return entryTrackerId(event) === trackerId
}

const byTimeThenMinute = (a: TrackerOccurrence, b: TrackerOccurrence) => a.at - b.at || a.minute - b.minute || a.key.localeCompare(b.key)
const byTimeThenId = (a: BabyEvent, b: BabyEvent) => a.at - b.at || a.id.localeCompare(b.id)

/** Entries grouped by tracker in one pass (events of no scheduled tracker are dropped), each group sorted once. */
function entriesByTracker(events: readonly BabyEvent[], trackerIds: ReadonlySet<string>, latestAt: number): Map<string, BabyEvent[]> {
  const groups = new Map<string, BabyEvent[]>()
  for (const event of events) {
    const id = entryTrackerId(event)
    if (id === undefined || !trackerIds.has(id) || event.at > latestAt) continue
    const group = groups.get(id)
    if (group) group.push(event)
    else groups.set(id, [event])
  }
  for (const group of groups.values()) group.sort(byTimeThenId)
  return groups
}

/** One ms of gap between neighbouring spans, or none when the neighbour shares this instant. */
function gapMs(distinctInstant: boolean): number {
  if (distinctInstant) return 1
  return 0
}

/**
 * From grace minutes before the time (never at or before an earlier time) until just before the next time's own
 * grace window opens, or the end of the planned window for the last one. A time always keeps its own grace after it,
 * so of two close times the earlier wins an entry in the overlap, but a late entry never reaches into the next
 * time's grace window. A time sharing its instant with a neighbour (DST gap) shares that instant instead of excluding it.
 */
function spanOf(chain: readonly TrackerOccurrence[], i: number, graceMs: number, window: ScheduleWindow): MatchSpan {
  const { at } = chain[i]
  const prev = chain[i - 1]
  const next = chain[i + 1]
  const afterPrev = prev ? prev.at + gapMs(prev.at < at) : Number.NEGATIVE_INFINITY
  const beforeNext = next ? next.at - gapMs(next.at > at) : Number.POSITIVE_INFINITY
  const beforeNextGrace = next ? next.at - graceMs - 1 : Number.POSITIVE_INFINITY
  const upper = next ? Math.min(beforeNext, Math.max(at + graceMs, beforeNextGrace)) : window.endMs - 1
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
 * child's. With `now`, entries stamped more than FUTURE_ENTRY_TOLERANCE_MIN ahead of it are ignored; without it
 * every entry counts. Returns occurrence key to entry id.
 */
export function matchOccurrences(
  occurrences: readonly TrackerOccurrence[],
  events: readonly BabyEvent[],
  config: MatchConfig,
  window: ScheduleWindow,
  now?: number,
): Map<string, string> {
  const graceMs = config.graceMin * MS_PER_MINUTE
  const latestAt = now === undefined ? Number.POSITIVE_INFINITY : now + FUTURE_ENTRY_TOLERANCE_MIN * MS_PER_MINUTE
  const sorted = [...occurrences].sort(byTimeThenMinute)
  const chains = new Map<string, TrackerOccurrence[]>()
  for (const o of sorted) chains.set(o.trackerId, [...(chains.get(o.trackerId) ?? []), o])
  const entries = entriesByTracker(events, new Set(chains.keys()), latestAt)
  return new Map([...chains].flatMap(([trackerId, chain]) => matchTracker(chain, entries.get(trackerId) ?? [], graceMs, window)))
}
