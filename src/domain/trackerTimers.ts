import { z } from 'zod'
import type { DraftEvent } from './events'
import type { NapAlert } from './notifications.model'
import type { TrackerDef } from './trackerStore.model'
import type { AlertHaptic, AlertVibration } from './trackerSync.model'
import type { TrackerTimerEntry, TrackerTimerMap } from './trackerTimers.model'

const MAX_TIMER_MINUTES = 1440
export const TRACKER_TIMER_ID_BASE = 400_000
export const TRACKER_TIMER_ID_COUNT = 50_000

const EntrySchema = z.object({ startedAt: z.int().positive() })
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

function trackerTimerAlertId(key: string): number {
  let hash = 2166136261
  for (let i = 0; i < key.length; i++) {
    hash ^= key.codePointAt(i) || 0
    hash = Math.imul(hash, 16777619)
  }
  return TRACKER_TIMER_ID_BASE + ((hash >>> 0) % TRACKER_TIMER_ID_COUNT)
}

function trackerIdFromKey(key: string): string {
  const idx = key.indexOf(':')
  return idx >= 0 ? key.slice(idx + 1) : key
}

function activeAlertTrackers(timers: TrackerTimerMap, trackers: readonly TrackerDef[]) {
  const byId = new Map(trackers.map((t) => [t.id, t]))
  const active: { key: string; startedAt: number; tracker: TrackerDef & { alertMin: number }; stepMs: number }[] = []
  for (const [key, entry] of Object.entries(timers)) {
    const tracker = byId.get(trackerIdFromKey(key))
    if (!tracker?.alertMin) continue
    active.push({
      key,
      startedAt: entry.startedAt,
      tracker: tracker as TrackerDef & { alertMin: number },
      stepMs: tracker.alertMin * 60_000,
    })
  }
  return active
}

/** Builds one-off alerts for running tracker timers that have an `alertMin` target (repeating every N min if enabled). */
export function trackerTimerAlerts(timers: TrackerTimerMap, trackers: readonly TrackerDef[], now: number): NapAlert[] {
  const out: NapAlert[] = []
  for (const { key, startedAt, tracker, stepMs } of activeAlertTrackers(timers, trackers)) {
    const step = tracker.alertRepeat ? Math.floor(Math.max(0, now - startedAt) / stepMs) + 1 : 1
    const at = startedAt + step * stepMs
    if (at <= now) continue
    const totalMin = step * tracker.alertMin
    const body = tracker.alertMessage.trim() || `${tracker.label} timer reached ${totalMin} minutes.`
    out.push({
      id: trackerTimerAlertId(key),
      at,
      title: `${tracker.label} (${totalMin} min)`,
      body,
      kind: 'tracker-timer',
    })
  }
  return out
}

/** Due timer milestones by `now` (one entry per `(key, step)` with its configured vibration and haptic pattern). */
export function dueTrackerTimers(
  timers: TrackerTimerMap,
  trackers: readonly TrackerDef[],
  now: number,
): { id: string; key: string; vibrate: AlertVibration; haptic: AlertHaptic; hapticPattern: string }[] {
  const due: { id: string; key: string; vibrate: AlertVibration; haptic: AlertHaptic; hapticPattern: string }[] = []
  for (const { key, startedAt, tracker, stepMs } of activeAlertTrackers(timers, trackers)) {
    const elapsed = now - startedAt
    if (elapsed < stepMs) continue
    const step = tracker.alertRepeat ? Math.floor(elapsed / stepMs) : 1
    due.push({
      id: `${key}:${step}`,
      key,
      vibrate: tracker.alertVibrate,
      haptic: tracker.alertHaptic,
      hapticPattern: tracker.alertHapticPattern,
    })
  }
  return due
}
