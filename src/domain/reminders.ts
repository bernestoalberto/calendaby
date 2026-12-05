import { z } from 'zod'
import type { AlertRepeat, NapAlert } from './notifications.model'
import type { Reminder, SaveCheck } from './reminders.model'

export const REMINDER_SLOTS = 20
export const REMINDER_TEXT_MAX = 80
export const REMINDER_ID_BASE = 300_000
/** Ids per slot: index 0 for daily or once, 1..7 for each weekday. */
const REMINDER_IDS_PER_SLOT = 8
export const REMINDER_ID_MAX = REMINDER_ID_BASE + REMINDER_SLOTS * REMINDER_IDS_PER_SLOT - 1
const SUNDAY = 1
const SATURDAY = 7
const DAYS_IN_WEEK = 7
/** The id offset used by daily and one-off reminders. */
const SINGLE_ID_OFFSET = 0
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/
const PAST_ONE_OFF = 'That one-off time has already passed.'
const NOT_A_DATE = 'That date does not exist.'
/** Rang at most this long ago: an overdue reminder may not have fired yet, so no sync cancels it. */
export const REMINDER_GRACE_MS = 3_600_000

const weekdaySchema = z.number().int().min(SUNDAY).max(SATURDAY)

/** True when the y-m-d names a real calendar day; `new Date` would roll 2027-02-31 into March. */
function isRealDate(date: string): boolean {
  const [y, mo, d] = date.split('-').map(Number)
  const built = new Date(y, mo - 1, d)
  return built.getFullYear() === y && built.getMonth() === mo - 1 && built.getDate() === d
}

/** The read shape. Past one-off dates load fine; `validateForSave` rejects them. */
export const reminderSchema = z.object({
  slot: z.number().int().min(0).max(REMINDER_SLOTS - 1),
  text: z.string().trim().min(1).max(REMINDER_TEXT_MAX),
  time: z.string().regex(TIME_PATTERN),
  repeat: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('once'), date: z.string().regex(DATE_PATTERN).refine(isRealDate, NOT_A_DATE) }),
    z.object({ kind: z.literal('daily') }),
    z.object({
      kind: z.literal('weekdays'),
      days: z.array(weekdaySchema).min(1).refine((d) => new Set(d).size === d.length, 'Days must be unique'),
    }),
  ]),
  enabled: z.boolean(),
}) satisfies z.ZodType<Reminder>

const hoursMinutes = (time: string): [number, number] => {
  const [h, m] = time.split(':').map(Number)
  return [h, m]
}

/** Local `time` on the day `offset` days after `now`. Rebuilt from fields, so DST keeps the wall clock. */
function atDay(now: number, offset: number, time: string): Date {
  const [h, m] = hoursMinutes(time)
  const base = new Date(now)
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset, h, m)
}

const calendarWeekday = (d: Date): number => d.getDay() + 1

/** Next local `time` after `now` on one of `days`, or any day when `days` is undefined. */
function nextOnDays(time: string, now: number, days?: readonly number[]): number | undefined {
  for (let offset = 0; offset <= DAYS_IN_WEEK; offset++) {
    const at = atDay(now, offset, time)
    if (at.getTime() > now && (!days || days.includes(calendarWeekday(at)))) return at.getTime()
  }
  return undefined
}

function onceAt(date: string, time: string): number {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, m] = hoursMinutes(time)
  return new Date(y, mo - 1, d, h, m).getTime()
}

/** When the reminder next rings after `now`, in local time; undefined when disabled or a fired one-off. */
export function nextOccurrence(r: Reminder, now: number): number | undefined {
  if (!r.enabled) return undefined
  switch (r.repeat.kind) {
    case 'once': {
      const at = onceAt(r.repeat.date, r.time)
      return at > now ? at : undefined
    }
    case 'daily':
      return nextOnDays(r.time, now)
    case 'weekdays':
      return nextOnDays(r.time, now, r.repeat.days)
    default:
      return r.repeat satisfies never
  }
}

/** Checks done only when the parent saves: a one-off must still be ahead. */
export function validateForSave(r: Reminder, now: number): SaveCheck {
  if (r.repeat.kind === 'once' && onceAt(r.repeat.date, r.time) <= now) return { ok: false, reason: PAST_ONE_OFF }
  return { ok: true }
}

/** The lowest unused slot, or undefined when all are taken. */
export function firstFreeSlot(reminders: readonly Pick<Reminder, 'slot'>[]): number | undefined {
  const used = new Set(reminders.map((r) => r.slot))
  for (let slot = 0; slot < REMINDER_SLOTS; slot++) if (!used.has(slot)) return slot
  return undefined
}

const reminderId = (slot: number, offset: number): number => REMINDER_ID_BASE + slot * REMINDER_IDS_PER_SLOT + offset

/** Notification ids a reminder owns: one per chosen weekday, otherwise one. */
export function reminderIds(r: Reminder): number[] {
  return r.repeat.kind === 'weekdays'
    ? r.repeat.days.map((day) => reminderId(r.slot, day))
    : [reminderId(r.slot, SINGLE_ID_OFFSET)]
}

function reminderAlert(baby: string, r: Reminder, id: number, at: number, repeat?: AlertRepeat): NapAlert {
  const alert: NapAlert = { id, at, title: `${baby}: reminder`, body: r.text, kind: 'reminder' }
  return repeat ? { ...alert, repeat } : alert
}

/** The wall-clock repeat of a reminder: every day, or every week on `weekday` (1 = Sunday .. 7 = Saturday). */
function repeatAt(time: string, weekday?: number): AlertRepeat {
  const [hour, minute] = hoursMinutes(time)
  return weekday === undefined ? { hour, minute } : { weekday, hour, minute }
}

function alertsFor(baby: string, r: Reminder, now: number): NapAlert[] {
  if (!r.enabled) return []
  if (r.repeat.kind !== 'weekdays') {
    const at = nextOccurrence(r, now)
    const repeat = r.repeat.kind === 'daily' ? repeatAt(r.time) : undefined
    return at === undefined ? [] : [reminderAlert(baby, r, reminderId(r.slot, SINGLE_ID_OFFSET), at, repeat)]
  }
  return r.repeat.days.flatMap((day) => {
    const at = nextOnDays(r.time, now, [day])
    return at === undefined ? [] : [reminderAlert(baby, r, reminderId(r.slot, day), at, repeatAt(r.time, day))]
  })
}

/** True when the reminder's `time` fell on a matching day within the grace window before `now`. */
function rangRecently(r: Reminder, now: number, day?: number): boolean {
  const since = now - REMINDER_GRACE_MS
  if (r.repeat.kind === 'once') {
    const at = onceAt(r.repeat.date, r.time)
    return at > since && at <= now
  }
  return [-1, 0].some((offset) => {
    const at = atDay(now, offset, r.time)
    return at.getTime() > since && at.getTime() <= now && (day === undefined || calendarWeekday(at) === day)
  })
}

/**
 * The keep set: ids of enabled reminders whose current time and day fell within the grace window. Built from the stored
 * reminders, so an edit to another time, a disable, a delete or the switch off drops the id and the next sync cancels it.
 */
export function recentReminderIds(reminders: readonly Reminder[], now: number): number[] {
  return reminders.flatMap((r) => {
    if (!r.enabled) return []
    if (r.repeat.kind === 'weekdays') return r.repeat.days.filter((d) => rangRecently(r, now, d)).map((d) => reminderId(r.slot, d))
    return rangRecently(r, now) ? [reminderId(r.slot, SINGLE_ID_OFFSET)] : []
  })
}

/** The parent's reminders as alerts; weekday reminders give one alert per chosen day, each with its own id. */
export function reminderAlerts(baby: string, reminders: readonly Reminder[], now: number): NapAlert[] {
  return reminders.flatMap((r) => alertsFor(baby, r, now))
}
