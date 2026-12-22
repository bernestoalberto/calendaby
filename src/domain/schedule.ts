import { DEFAULT_DAY_START, DEFAULT_NIGHT_START } from './sharedSettings.js'

export type WakeWindows =[number | null, number | null, number | null, number | null]

export interface Schedule {
  dayStartMin: number
  nightStartMin: number
  wakeWindows: WakeWindows
  napLength: number | null
  /** Minutes after midnight the counted day starts (Today's totals, handoff, widget); absent or 0 is midnight. Per phone. */
  countFromMin?: number
}

export const DEFAULT_NAP_LENGTH_MIN = 60
/** The per-phone setting that holds when the counted day starts, and its starting value (midnight). */
export const COUNT_FROM_KEY = 'countDayFrom'
export const DEFAULT_COUNT_FROM = '00:00'

/** For the trusted default strings only; stored values go through parseClockMin. */
function defaultClockMin(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number)
  return hours * 60 + minutes
}

/** Day start and night start are usable only in this order. */
export const isDayPair = (dayStartMin: number, nightStartMin: number) => dayStartMin < nightStartMin

export const DEFAULT_SCHEDULE: Schedule = {
  dayStartMin: defaultClockMin(DEFAULT_DAY_START),
  nightStartMin: defaultClockMin(DEFAULT_NIGHT_START),
  wakeWindows: [null, null, null, null],
  napLength: null,
}

interface ActiveWindow {
  kind: 'nap' | 'bedtime'
  minutes: number | null
  napIndex: number
}

const CLOCK_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const INT_RE = /^[1-9]\d{1,2}$/
const EMPTY_WINDOWS: WakeWindows = [null, null, null, null]

export function parseClockMin(raw: string | undefined): number | undefined {
  if (raw === undefined) return undefined
  const m = CLOCK_RE.exec(raw)
  if (!m) return undefined
  return Number(m[1]) * 60 + Number(m[2])
}

function parseIntInRange(raw: string, min: number, max: number): number | undefined {
  if (!INT_RE.test(raw)) return undefined
  const n = Number(raw)
  return n >= min && n <= max ? n : undefined
}

function parseWakeWindows(raw: string | undefined): WakeWindows {
  if (!raw) return [...EMPTY_WINDOWS]
  const parts = raw.split(',')
  if (parts.length !== 4) return [...EMPTY_WINDOWS]
  const out: (number | null)[] = []
  for (const part of parts) {
    if (part === '') {
      out.push(null)
    } else {
      const n = parseIntInRange(part, 15, 720)
      if (n === undefined) return [...EMPTY_WINDOWS]
      out.push(n)
    }
  }
  return [out[0], out[1], out[2], out[3]]
}

export function parseSchedule(settings: {
  dayStart?: string
  nightStart?: string
  wakeWindows?: string
  napLength?: string
  countFrom?: string
}): Schedule {
  let dayStartMin = parseClockMin(settings.dayStart) ?? DEFAULT_SCHEDULE.dayStartMin
  let nightStartMin = parseClockMin(settings.nightStart) ?? DEFAULT_SCHEDULE.nightStartMin
  if (!isDayPair(dayStartMin, nightStartMin)) {
    dayStartMin = DEFAULT_SCHEDULE.dayStartMin
    nightStartMin = DEFAULT_SCHEDULE.nightStartMin
  }
  const countFromMin = parseClockMin(settings.countFrom) ?? 0
  const napLength = settings.napLength ? (parseIntInRange(settings.napLength, 10, 240) ?? null) : null
  return {
    dayStartMin,
    nightStartMin,
    wakeWindows: parseWakeWindows(settings.wakeWindows),
    napLength,
    ...(countFromMin ? { countFromMin } : {}),
  }
}

export function formatWakeWindows(w: WakeWindows): string {
  if (w.every((n) => n === null)) return ''
  return w.map((n) => (n === null ? '' : String(n))).join(',')
}

export function minuteOfDay(ms: number): number {
  const d = new Date(ms)
  return d.getHours() * 60 + d.getMinutes()
}

/** Local epoch ms at `min` minutes from `dayMidnight`; handles negative minutes without an extra hour shift. */
export function atMinute(dayMidnight: number, min: number): number {
  const d = new Date(dayMidnight)
  d.setHours(0, min, 0, 0)
  return d.getTime()
}

/** Start of the counted day that `ms` falls in: today at the count-from time, or yesterday's while it is still earlier. */
export function countDayStart(ms: number, schedule: Schedule): number {
  const midnight = dayMidnightOf(ms)
  const start = atMinute(midnight, schedule.countFromMin ?? 0)
  if (start <= ms) return start
  const d = new Date(midnight)
  d.setDate(d.getDate() - 1)
  return atMinute(d.getTime(), schedule.countFromMin ?? 0)
}

export function isDaytime(ms: number, schedule: Schedule): boolean {
  const m = minuteOfDay(ms)
  return m >= schedule.dayStartMin && m < schedule.nightStartMin
}

function dayMidnightOf(ms: number): number {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * Picks whether the next sleep is a nap (and which parent-set slot applies) or bedtime.
 * Bedtime applies, only if the parent set a bedtime window, once the next sleep would fall at or after night start minus one nap length.
 */
export function activeWindow(input: {
  awakeSince: number
  dayNaps: number
  schedule: Schedule
  autoWakeMin?: number
  usualNapMin?: number
}): ActiveWindow {
  const { awakeSince, dayNaps, schedule, autoWakeMin, usualNapMin } = input
  const napLen = schedule.napLength ?? usualNapMin ?? DEFAULT_NAP_LENGTH_MIN
  const cutoff = atMinute(dayMidnightOf(awakeSince), schedule.nightStartMin - napLen)
  const napSlotMin = dayNaps < 3 ? schedule.wakeWindows[dayNaps] : null
  const candidate = napSlotMin ?? autoWakeMin
  const isBedtime =
    schedule.wakeWindows[3] !== null &&
    (awakeSince >= cutoff ||
    (candidate !== undefined && awakeSince + candidate * 60_000 >= cutoff) ||
    (candidate === undefined && awakeSince + schedule.wakeWindows[3] * 60_000 >= cutoff))

  if (isBedtime) return { kind: 'bedtime', minutes: schedule.wakeWindows[3], napIndex: dayNaps }
  return { kind: 'nap', minutes: napSlotMin, napIndex: dayNaps }
}

/** Bedtime may run this long past night start; the same end as the usual-bedtime window. */
const BEDTIME_LATEST_AFTER_NIGHT_MIN = 240

/** When a parent-set window falls due, or undefined if it would ring in the night. */
export function setWindowTarget(awakeSince: number, kind: 'nap' | 'bedtime', minutes: number, schedule: Schedule): number | undefined {
  const woke = minuteOfDay(awakeSince)
  // Early risers: up to an hour before day start is an ordinary morning, not a night waking.
  if (woke < schedule.dayStartMin - 60 || woke >= schedule.nightStartMin) return undefined
  const t = awakeSince + minutes * 60_000
  if (kind === 'nap') return isDaytime(t, schedule) ? t : undefined
  const latest = atMinute(dayMidnightOf(awakeSince), schedule.nightStartMin + BEDTIME_LATEST_AFTER_NIGHT_MIN)
  return t < latest ? t : undefined
}
