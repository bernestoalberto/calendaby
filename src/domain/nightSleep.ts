import { dayKey } from './dayKey.js'
import type { BabyEvent } from './events.js'
import type { NightSleepConfig, PlannedNightSleep, SleepEvent } from './nightSleep.model.js'
import { atMinute, type Schedule } from './schedule.js'
import { boundedInt } from './timingConfig.js'

export const NIGHT_SLEEP_NOTE = 'Automatic night sleep'
const DAY_MS = 86_400_000
/** How long after day start a logged wake still counts as ending the night. */
const LATE_WAKE_MS = 4 * 3_600_000
const NIGHT_ID_PREFIX = 'auto-night'
const AUTO_WAKE_PREFIX = `${NIGHT_ID_PREFIX}-end-`

export const DEFAULT_NIGHT_SLEEP_CONFIG: NightSleepConfig = { enabled: true, endGraceMin: 60, lookbackNights: 3 }

/** Reads the automatic night sleep settings; a missing or unreadable value falls back to the default. */
export function parseNightSleepConfig(read: (key: string) => string | undefined): NightSleepConfig {
  return {
    enabled: read('autoNightSleep') !== 'off',
    endGraceMin: boundedInt(read('autoNightEndGraceMin'), 0, 240, DEFAULT_NIGHT_SLEEP_CONFIG.endGraceMin),
    lookbackNights: boundedInt(read('autoNightLookback'), 1, 7, DEFAULT_NIGHT_SLEEP_CONFIG.lookbackNights),
  }
}

export function nightSleepId(childId: string, night: Date, phase: 'start' | 'end'): string {
  return `${NIGHT_ID_PREFIX}-${phase}-${childId}-${dayKey(night)}`
}

/** True when the baby is down at `at`: the last sleep entry at or before it is a start. */
function asleepAt(sleeps: readonly SleepEvent[], at: number): boolean {
  return sleeps.findLast((e) => e.at <= at)?.phase === 'start'
}

const sleepsInOrder = (events: readonly BabyEvent[]): SleepEvent[] => events.filter((e): e is SleepEvent => e.kind === 'sleep').sort((a, b) => a.at - b.at)

/** True when the next sleep entry after day start is a wake soon enough to be the one that ended the night. */
function wakeLoggedLater(sleeps: readonly SleepEvent[], dayStartAt: number): boolean {
  const next = sleeps.find((e) => e.at > dayStartAt)
  return next?.phase === 'end' && next.at <= dayStartAt + LATE_WAKE_MS
}

/** An automatic wake as the app wrote it: once a parent has changed its time or note, it is theirs. */
const isAutoWake = (e: SleepEvent, schedule: Schedule): boolean =>
  e.id.startsWith(AUTO_WAKE_PREFIX) && e.note === NIGHT_SLEEP_NOTE && e.at === atMinute(e.at, schedule.dayStartMin)

/**
 * Automatic wakes that a parent's own wake has replaced, so the app removes them: the parent logged one later that night,
 * or an earlier one that had already ended the sleep.
 */
export function staleNightWakes(events: readonly BabyEvent[], schedule: Schedule): string[] {
  const sleeps = sleepsInOrder(events)
  return sleeps.flatMap((wake, i) => {
    if (!isAutoWake(wake, schedule)) return []
    const before = sleeps[i - 1]
    const endedAlready = before?.phase === 'end' && before.at > atMinute(wake.at - DAY_MS, schedule.nightStartMin)
    return endedAlready || wakeLoggedLater(sleeps, wake.at) ? [wake.id] : []
  })
}

function planNight(sleeps: readonly SleepEvent[], night: Date, childId: string, schedule: Schedule, now: number, config: NightSleepConfig): PlannedNightSleep[] {
  const start = atMinute(night.getTime(), schedule.nightStartMin)
  const next = new Date(night)
  next.setDate(next.getDate() + 1)
  const end = atMinute(next.getTime(), schedule.dayStartMin)
  if (now < start) return []

  const planned: PlannedNightSleep[] = []
  let known = sleeps
  const noneInWindow = !sleeps.some((e) => e.at >= start && e.at <= end)
  if (noneInWindow && !asleepAt(sleeps, start)) {
    planned.push({ id: nightSleepId(childId, night, 'start'), at: start, phase: 'start' })
    known = [...sleeps, { kind: 'sleep', phase: 'start', at: start, id: planned[0].id, loggedBy: '' }]
  }
  const settled = end + config.endGraceMin * 60_000
  // Asleep at day start too, so a wake is never added that `staleNightWakes` would then remove.
  const stillDown = asleepAt(known, end) && asleepAt(known, settled)
  if (now >= settled && stillDown && !wakeLoggedLater(known, end)) planned.push({ id: nightSleepId(childId, night, 'end'), at: end, phase: 'end' })
  return planned
}

/** Kept beside the written ids when the app removes its own wake, so undoing the parent's wake can bring it back. */
export const removedMark = (id: string): string => `removed:${id}`

/**
 * The planned entries this phone has not written yet. One a parent deleted stays deleted. A wake the app removed itself comes
 * back under a second id, because the server never takes a deleted id again.
 */
export function unwrittenNightSleep(planned: readonly PlannedNightSleep[], written: ReadonlySet<string>): PlannedNightSleep[] {
  return planned.flatMap((p) => {
    if (!written.has(p.id)) return [p]
    const id = `${p.id}-again`
    return written.has(removedMark(p.id)) && !written.has(id) ? [{ ...p, id }] : []
  })
}

/**
 * The sleep entries to add for the night window (night start to the next day start), for tonight and the last few nights.
 * Anything a parent already logged in a night is left alone; the only thing added then is a missing wake once the grace has passed.
 */
export function planNightSleep(events: readonly BabyEvent[], schedule: Schedule, now: number, childId: string, config: NightSleepConfig): PlannedNightSleep[] {
  if (!config.enabled) return []
  const sleeps = sleepsInOrder(events)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  // Last night started yesterday, so the window reaches back one day further than the number of nights.
  return Array.from({ length: config.lookbackNights + 1 }, (_, back) => {
    const night = new Date(today)
    night.setDate(night.getDate() - (config.lookbackNights - back))
    return night
  }).flatMap((night) => planNight(sleeps, night, childId, schedule, now, config))
}
