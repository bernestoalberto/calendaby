import { z } from 'zod'
import type { AppointmentWho } from './appointments.model.js'

/** `review` means the email looked like an appointment but no usable time was found. */
const AppointmentStatus = z.enum(['proposed', 'review', 'confirmed', 'dismissed'])
/** Missing stays missing (rows from before `who`); a value outside the list is unknown, so it is kept private. */
const Who = z.enum(['baby', 'caregiver', 'unknown']).optional().catch('unknown')

export const Appointment = z.object({
  id: z.string().min(1), // gmail:<message id>, so importing the same email twice is a no-op
  title: z.string().min(1),
  provider: z.string().optional(),
  location: z.string().optional(),
  startsAt: z.number().int().positive().optional(), // epoch ms
  endsAt: z.number().int().positive().optional(),
  status: AppointmentStatus,
  who: Who,
  /** Set by the server on every read; missing in a cache saved before the server sent it. */
  health: z.boolean().optional(),
})
export type Appointment = z.infer<typeof Appointment>

/** The one place that decides who a visit is for: a missing value means the baby. */
export function visitWho(visit: Pick<Appointment, 'who'>): AppointmentWho {
  return Who.parse(visit.who) ?? 'baby'
}

/** False for a caregiver's or unknown visit: its details stay out of alerts, notifications and shared notes. */
export function isBabyVisit(visit: Pick<Appointment, 'who'>): boolean {
  return visitWho(visit) === 'baby'
}
