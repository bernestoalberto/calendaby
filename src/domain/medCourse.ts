import { z } from 'zod'
import type { DraftEvent } from './events.js'
import type { NapAlert } from './notifications.model.js'
import type { AddedCourses, MedCourse, MedCourseInput, MedCourseView } from './medCourse.model.js'

export const COURSE_SETTING = 'medCourses'
const MAX_COURSES = 3
export const MAX_COURSE_DAYS = 60
export const MAX_COURSE_DOSES = 4
const NAME_MAX = 40
const NOTE_MAX = 60
/**
 * Every remaining dose is its own one-off alert: a repeating phone alarm has no end date, so it would go on asking for a
 * dose after the course is over. Android holds at most 500 alarms per app; this many covers 3 courses of 10 days, 4 a day.
 */
const MAX_COURSE_ALERTS = 120
/** How late a dose alert may still ring (Android gives it a one-hour window); until then opening the app must not cancel it. */
const LATE_RING_MS = 3_600_000
const DAY_MS = 86_400_000
/** Notification ids: base + course slot * IDS_PER_COURSE + day * MAX_COURSE_DOSES + time. Clear of reminders (300k) and tracker timers (400k). */
const COURSE_ID_BASE = 500_000
const IDS_PER_COURSE = 1000
/** A course's slot comes from its own id, so its alerts keep their ids when another course is added or stopped. */
const COURSE_SLOTS = 100_000

/** True for a notification id this file hands out, so alerts left from before a restart can be found and cancelled. */
export const isCourseAlertId = (id: number): boolean => id >= COURSE_ID_BASE && id < COURSE_ID_BASE + COURSE_SLOTS * IDS_PER_COURSE

/** The times of day for 1 to 4 doses, spread through the waking day. */
const TIMES_BY_DOSES: Record<number, string[]> = {
  1: ['09:00'],
  2: ['08:00', '20:00'],
  3: ['08:00', '14:00', '20:00'],
  4: ['08:00', '12:00', '16:00', '20:00'],
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/
const courseSchema = z.object({
  id: z.string().min(1),
  childId: z.string().min(1),
  name: z.string().trim().min(1).max(NAME_MAX),
  doseMl: z.number().positive().max(50).optional(),
  startedAt: z.int().positive(),
  days: z.int().min(1).max(MAX_COURSE_DAYS),
  times: z.array(z.string().regex(TIME)).min(1).max(MAX_COURSE_DOSES),
  note: z.string().max(NOTE_MAX),
}) satisfies z.ZodType<MedCourse>

/** Stored courses; anything unreadable is no courses. */
export function parseCourses(raw: string | undefined): MedCourse[] {
  if (!raw) return []
  try {
    const parsed = z.array(courseSchema).safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : []
  } catch {
    // Unreadable stored courses mean none, rather than a broken Today screen.
    return []
  }
}

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, Math.round(n) || lo))

/** A course from what was typed, or undefined without a medicine name. */
export function buildCourse(input: MedCourseInput, childId: string, now: number, id: string): MedCourse | undefined {
  const name = input.name.trim().slice(0, NAME_MAX)
  if (!name) return undefined
  const perDay = clamp(input.perDay, 1, MAX_COURSE_DOSES)
  const course: MedCourse = { id, childId, name, startedAt: Math.round(now), days: clamp(input.days, 1, MAX_COURSE_DAYS), times: TIMES_BY_DOSES[perDay], note: input.note.trim().slice(0, NOTE_MAX) }
  return input.doseMl && input.doseMl > 0 ? { ...course, doseMl: input.doseMl } : course
}

const startDay = (c: MedCourse): Date => {
  const s = new Date(c.startedAt)
  return new Date(s.getFullYear(), s.getMonth(), s.getDate())
}

/** The local time of dose `time` on course day `day` (0 = the start day). Rebuilt from fields so DST keeps the wall clock. */
function doseAt(c: MedCourse, day: number, time: string): number {
  const start = startDay(c)
  const [h, m] = time.split(':').map(Number)
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + day, h, m).getTime()
}

/** 1 on the start day. Past `days` the course is over. */
export function courseDay(c: MedCourse, now: number): number {
  const today = new Date(now)
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  return Math.round((midnight - startDay(c).getTime()) / DAY_MS) + 1
}

/** Every scheduled dose after the course started, in order, as day, time index and ms. */
function doses(c: MedCourse): { day: number; index: number; at: number }[] {
  return Array.from({ length: c.days }, (_, day) => day).flatMap((day) =>
    c.times.map((time, index) => ({ day, index, at: doseAt(c, day, time) })).filter((d) => d.at > c.startedAt),
  )
}

/** The next scheduled dose after `now`, or undefined once the last one has passed. */
export function nextDose(c: MedCourse, now: number): number | undefined {
  return doses(c).find((d) => d.at > now)?.at
}

const isRunning = (c: MedCourse, now: number): boolean => courseDay(c, now) <= c.days

/** The running courses of one child, ready for Today. */
export function activeCourseViews(courses: readonly MedCourse[], childId: string, now: number): MedCourseView[] {
  return courses
    .filter((c) => c.childId === childId && isRunning(c, now))
    .map((c) => ({ id: c.id, name: c.name, dayText: `Day ${Math.max(1, courseDay(c, now))} of ${c.days}`, nextAt: nextDose(c, now), note: c.note }))
}

const courseSlot = (courseId: string): number => [...courseId].reduce((hash, ch) => (hash * 31 + (ch.codePointAt(0) ?? 0)) % COURSE_SLOTS, 0)

const alertId = (courseId: string, day: number, index: number): number =>
  COURSE_ID_BASE + courseSlot(courseId) * IDS_PER_COURSE + day * MAX_COURSE_DOSES + index

/** The remaining doses of every course, soonest first. `babyNames` is by child id; a course whose baby is gone is silent. */
export function courseAlerts(courses: readonly MedCourse[], babyNames: Readonly<Record<string, string>>, now: number): NapAlert[] {
  return courses
    .flatMap((c) => {
      const baby = babyNames[c.childId]
      if (baby === undefined) return []
      return doses(c)
        .filter((d) => d.at > now)
        .map((d): NapAlert => ({
          id: alertId(c.id, d.day, d.index),
          at: d.at,
          title: `${baby}: ${c.name}`,
          body: `Day ${d.day + 1} of ${c.days}: time for ${c.name}${c.note ? ` (${c.note})` : ''}.`,
          kind: 'reminder',
        }))
    })
    .toSorted((a, b) => a.at - b.at)
    .slice(0, MAX_COURSE_ALERTS)
}

/** Ids of doses due in the last hour, whose alert may still be about to ring. */
export function recentCourseAlertIds(courses: readonly MedCourse[], now: number): number[] {
  return courses.flatMap((c) =>
    doses(c)
      .filter((d) => d.at <= now && d.at > now - LATE_RING_MS)
      .map((d) => alertId(c.id, d.day, d.index)),
  )
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase()

/** The stored courses with `inputs` started for one baby, or a problem to show. Finished courses are dropped here. */
export function addCourses(
  stored: readonly MedCourse[],
  inputs: readonly MedCourseInput[],
  childId: string,
  now: number,
  newId: () => string,
): AddedCourses {
  const running = stored.filter((c) => isRunning(c, now))
  const twice = inputs.find((input) => running.some((c) => c.childId === childId && sameName(c.name, input.name)))
  if (twice) return { courses: running, added: [], problem: `A ${twice.name.trim()} course is already running.` }
  const added = inputs.map((input) => buildCourse(input, childId, now, newId())).filter((c) => c !== undefined)
  if (running.length + added.length > MAX_COURSES) {
    return { courses: running, added: [], problem: `You can run ${MAX_COURSES} courses at once. Stop one first.` }
  }
  return { courses: [...running, ...added], added }
}

/** The medicine entry for one dose of a course. */
export function courseDoseDraft(c: Pick<MedCourse, 'name' | 'doseMl'>, at: number): DraftEvent {
  return { kind: 'med', at, name: c.name, ...(c.doseMl ? { doseMl: c.doseMl } : {}) }
}
