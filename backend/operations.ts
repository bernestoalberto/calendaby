import { z } from 'zod'
import { Appointment } from '../src/domain/appointments.js'
import { BabyEvent } from '../src/domain/events.js'
import type { Db } from './db.js'
import { flagAppointments } from './healthTerms.js'

function operation<S extends z.ZodType, R>(description: string, input: S, run: (db: Db, input: z.infer<S>) => R) {
  return { description, input, run }
}

/** An operation on rows that belong to one user. The id comes from the verified sign-in, never from the input. */
function userOperation<S extends z.ZodType, R>(description: string, input: S, run: (db: Db, input: z.infer<S>, userId: string) => R) {
  return { description, input, run }
}

// The key is the operationId: it names the agent tool, and the route for a user operation.

/** Not served over HTTP: these rows have no owner, so only the agent uses them, on a log it makes for one request. */
export const operations = {
  recordEvents: operation(
    'Store baby events, skipping ids already stored.',
    z.strictObject({ events: z.array(BabyEvent) }),
    (db, { events }) => ({ stored: db.insert(events) }),
  ),
  listEvents: operation(
    'List events at or after an epoch-ms time, oldest first.',
    z.strictObject({ since: z.number().int().nonnegative() }),
    (db, { since }) => db.since(since),
  ),
}

export const userOperations = {
  listAppointments: userOperation(
    'List imported appointments, soonest first; those without a time come last.',
    z.strictObject({}),
    (db, _input, userId) => flagAppointments(db.listHealthTerms(), db.appointments(userId)),
  ),
  setAppointmentStatus: userOperation(
    'Confirm or dismiss an appointment. An appointment without a time cannot be confirmed.',
    z.strictObject({ id: Appointment.shape.id, status: z.enum(['confirmed', 'dismissed']) }),
    (db, { id, status }, userId) => ({ updated: db.setAppointmentStatus(userId, id, status) }),
  ),
}
