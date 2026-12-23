import type { Appointment } from './appointments.js'

/** Who a visit is for; `unknown` is as private as `caregiver`. */
export type AppointmentWho = NonNullable<Appointment['who']>
