import { z } from 'zod'
import type { DraftEvent } from './events'
import type { NapAlert } from './notifications.model'
import type { MedCourse, MedCourseInput, MedCourseView } from './medCourse.model'

export const COURSE_SETTING = 'medCourses'
export const MAX_COURSES = 3
const MAX_DAYS = 60
const MAX_PER_DAY = 4
const NAME_MAX = 40
const NOTE_MAX = 60
/** Alerts for a course are one-offs for today and tomorrow only, renewed on every sync, so an ended course leaves none. */
const ALERT_WINDOW_DAYS = 2
const DAY_MS = 86_400_000
/** Notification ids: base + course index * IDS_PER_COURSE + day * MAX_PER_DAY + time. Clear of reminders (300k) and tracker timers (400k). */
export const COURSE_ID_BASE = 500_000
const IDS_PER_COURSE = 1000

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
  days: z.int().min(1).max(MAX_DAYS),
  times: z.array(z.string().regex(TIME)).min(1).max(MAX_PER_DAY),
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
  const perDay = clamp(input.perDay, 1, MAX_PER_DAY)
  const course: MedCourse = { id, childId, name, startedAt: Math.round(now), days: clamp(input.days, 1, MAX_DAYS), times: TIMES_BY_DOSES[perDay], note: input.note.trim().slice(0, NOTE_MAX) }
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

/** Doses in the next two days as one-off alerts. Ids repeat per course index, day and time, so a sync cancels dropped ones. */
export function courseAlerts(baby: string, courses: readonly MedCourse[], now: number): NapAlert[] {
  return courses.flatMap((c, courseIndex) => {
    if (!isRunning(c, now)) return []
    const firstDay = Math.max(0, courseDay(c, now) - 1)
    return doses(c)
      .filter((d) => d.at > now && d.day >= firstDay && d.day < firstDay + ALERT_WINDOW_DAYS)
      .map((d): NapAlert => ({
        id: COURSE_ID_BASE + courseIndex * IDS_PER_COURSE + d.day * MAX_PER_DAY + d.index,
        at: d.at,
        title: `${baby}: ${c.name}`,
        body: c.note ? `Time for ${c.name} (${c.note}).` : `Time for ${c.name}.`,
        kind: 'reminder',
      }))
  })
}

/** The medicine entry for one dose of a course. */
export function courseDoseDraft(c: Pick<MedCourse, 'name' | 'doseMl'>, at: number): DraftEvent {
  return { kind: 'med', at, name: c.name, ...(c.doseMl ? { doseMl: c.doseMl } : {}) }
}
