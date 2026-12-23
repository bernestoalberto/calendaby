import { z } from 'zod'
import type { Appointment } from '../src/domain/appointments.js'
import type { CalendarEvent } from '../src/domain/calendar.model.js'

/** One row of `health_term`: a word or phrase that marks a visit as health care (include), rules it out
 * (exclude), or is passed over when looking for excludes (except). */
export const HealthTermSchema = z.object({
  term: z.string().trim().min(1),
  kind: z.enum(['include', 'exclude', 'except']),
  /** "2 pt" is pints and "3pm PT" a time zone, not physical therapy. */
  notAfterNumber: z.boolean(),
  /** "Dr" in an address is Drive, not Doctor. */
  skipLocation: z.boolean(),
})
export type HealthTerm = z.infer<typeof HealthTermSchema>

export interface HealthMatcher {
  kind: HealthTerm['kind']
  skipLocation: boolean
  pattern: RegExp
}

/** The text of one visit: `location` is kept apart because some terms ignore it. */
export interface VisitText {
  names: string[]
  location: string
}

export type FlaggedAppointment = Appointment & { health: boolean }
export type FlaggedCalendarEvent = CalendarEvent & { health: boolean }
