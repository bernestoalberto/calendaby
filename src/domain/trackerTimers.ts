import { z } from 'zod'
import type { DraftEvent } from './events'
import type { TrackerDef } from './trackerStore.model'
import type { TrackerTimerEntry, TrackerTimerMap } from './trackerTimers.model'

const MAX_TIMER_MINUTES = 1440

const EntrySchema = z.object({ startedAt: z.number().int().positive() })
const MapSchema = z.record(z.string(), EntrySchema)

export function trackerTimerKey(childId: string, trackerId: string): string {
  return `${childId}:${trackerId}`
}

/** Reads stored tracker timers safely; corrupt JSON falls back to an empty map. */
export function parseTrackerTimers(raw: string | undefined): TrackerTimerMap {
  if (!raw) return {}
  try {
    const parsed = MapSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : {}
  } catch {
    return {}
  }
}

export function startTrackerTimer(timers: TrackerTimerMap, key: string, now: number): TrackerTimerMap {
  if (timers[key]) return timers
  return { ...timers, [key]: { startedAt: Math.round(now) } }
}

export function cancelTrackerTimer(timers: TrackerTimerMap, key: string): TrackerTimerMap {
  if (!timers[key]) return timers
  const next = { ...timers }
  delete next[key]
  return next
}

export function clearTrackerTimersForTracker(timers: TrackerTimerMap, trackerId: string): TrackerTimerMap {
  const suffix = `:${trackerId}`
  const entries = Object.entries(timers).filter(([k]) => !k.endsWith(suffix))
  return entries.length === Object.keys(timers).length ? timers : Object.fromEntries(entries)
}

export function stopTrackerTimer(
  timers: TrackerTimerMap,
  tracker: TrackerDef,
  key: string,
  now: number,
): { next: TrackerTimerMap; draft?: DraftEvent } {
  const entry: TrackerTimerEntry | undefined = timers[key]
  if (!entry) return { next: timers }
  const next = cancelTrackerTimer(timers, key)
  const durationMin = Math.min(MAX_TIMER_MINUTES, Math.max(1, Math.round((now - entry.startedAt) / 60_000)))
  const draft: DraftEvent = {
    kind: 'activity',
    at: entry.startedAt,
    type: tracker.id,
    durationMin,
  }
  return { next, draft }
}

export function trackerElapsedMs(timers: TrackerTimerMap, key: string, now: number): number | undefined {
  const entry = timers[key]
  if (!entry) return undefined
  return Math.max(0, now - entry.startedAt)
}

export function hasRunningTrackerTimer(timers: TrackerTimerMap): boolean {
  return Object.keys(timers).length > 0
}

export function formatTimerClock(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSec / 3600)
  const minutes = Math.floor((totalSec % 3600) / 60)
  const seconds = totalSec % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}
