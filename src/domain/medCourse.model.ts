/** A prescription course on one phone: one medicine, a few times a day, for a set number of days. */
export interface MedCourse {
  id: string
  childId: string
  name: string
  doseMl?: number
  /** When the course began (ms). The first dose is logged then; scheduled doses before it are skipped. */
  startedAt: number
  days: number
  /** Local HH:MM, 1 to 4, in order. */
  times: string[]
  /** Short note such as "with food". */
  note: string
}

/** What the parent types to start a course. */
export interface MedCourseInput {
  name: string
  doseMl?: number
  days: number
  perDay: number
  note: string
}

/** A running course as Today shows it. */
export interface MedCourseView {
  id: string
  name: string
  /** "Day 3 of 10". */
  dayText: string
  /** The next scheduled dose time (ms), or undefined once today's last dose has passed on the last day. */
  nextAt?: number
  note: string
}

/** What starting courses gives back: everything to store, the new ones, and why nothing started. */
export interface AddedCourses {
  courses: MedCourse[]
  added: MedCourse[]
  problem?: string
}
