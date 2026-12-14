import type { BabyEvent } from './events.js'
import type { NightSleepConfig, PlannedNightSleep, SleepEvent } from './nightSleep.model.js'
import { atMinute, type Schedule } from './schedule.js'
import { boundedInt } from './timingConfig.js'

export const NIGHT_SLEEP_NOTE = 'Automatic night sleep'
const NIGHT_ID_PREFIX = 'auto-night'

export const DEFAULT_NIGHT_SLEEP_CONFIG: NightSleepConfig = { enabled: true, endGraceMin: 60, lookbackNights: 3 }

/** Reads the automatic night sleep settings; a missing or unreadable value falls back to the default. */
export function parseNightSleepConfig(read: (key: string) => string | undefined): NightSleepConfig {
  return {
    enabled: read('autoNightSleep') !== 'off',
    endGraceMin: boundedInt(read('autoNightEndGraceMin'), 0, 240, DEFAULT_NIGHT_SLEEP_CONFIG.endGraceMin),
    lookbackNights: boundedInt(read('autoNightLookback'), 1, 7, DEFAULT_NIGHT_SLEEP_CONFIG.lookbackNights),
  }
}

const pad = (n: number) => String(n).padStart(2, '0')
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function nightSleepId(childId: string, night: Date, phase: 'start' | 'end'): string {
  return `${NIGHT_ID_PREFIX}-${phase}-${childId}-${dayKey(night)}`
}

/** True when the baby is down at `at`: the last sleep entry at or before it is a start. */
function asleepAt(sleeps: readonly SleepEvent[], at: number): boolean {
  return sleeps.findLast((e) => e.at <= at)?.phase === 'start'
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
  if (now >= settled && asleepAt(known, settled)) planned.push({ id: nightSleepId(childId, night, 'end'), at: end, phase: 'end' })
  return planned
}

/**
 * The sleep entries to add for the night window (night start to the next day start), for tonight and the last few nights.
 * Anything a parent already logged in a night is left alone; the only thing added then is a missing wake once the grace has passed.
 */
export function planNightSleep(events: readonly BabyEvent[], schedule: Schedule, now: number, childId: string, config: NightSleepConfig): PlannedNightSleep[] {
  if (!config.enabled) return []
  const sleeps = events.filter((e): e is SleepEvent => e.kind === 'sleep').sort((a, b) => a.at - b.at)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  // Last night started yesterday, so the window reaches back one day further than the number of nights.
  return Array.from({ length: config.lookbackNights + 1 }, (_, back) => {
    const night = new Date(today)
    night.setDate(night.getDate() - (config.lookbackNights - back))
    return night
  }).flatMap((night) => planNight(sleeps, night, childId, schedule, now, config))
}
