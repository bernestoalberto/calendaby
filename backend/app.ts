import { Hono } from 'hono'
import { z } from 'zod'
import type { CalEvent } from './calendar.js'
import type { Appointment } from '../src/domain/appointments.js'
import { authenticate, type Verifier } from './auth.js'
import { mountEntitlement, PAID_ROUTES, requireEntitlement } from './entitlement.js'
import type { Entitlements } from './entitlementTypes.js'
import type { PlayClient } from './playTypes.js'
import type { StripeClient } from './stripe.model.js'
import { openDb, type Db } from './db.js'
import { GoogleError } from './gmail.js'
import { userOperations } from './operations.js'
import { mountSharing, type Env, type SharedProvider } from './sharing.js'

/** Finds proposed appointments in the user's mail. Injected so tests never touch Gmail or a model. */
export type Importer = (userId: string, now: string) => Promise<Appointment[]>

interface AppOptions {
  verify?: Verifier
  importer?: Importer
  calendar?: (userId: string, from: number, to: number) => Promise<CalEvent[]>
  shared?: SharedProvider
  /** When set, the paid routes answer 402 to a signed-in user without a subscription. Left out, nothing is gated. */
  entitlements?: Entitlements
  play?: PlayClient
  stripe?: StripeClient
  /** The clock the subscription routes read. Tests pin it so their expiry dates never go stale. */
  now?: () => number
}

const ImportInput = z.strictObject({ now: z.string().min(1) })
const CalendarInput = z.strictObject({ from: z.number().int().nonnegative(), to: z.number().int().positive() })

export function createApp(db: Db, { verify, importer, calendar, shared, entitlements, play, stripe, now }: AppOptions = {}) {
  const app = new Hono<Env>()
  app.use('*', async (c, next) => {
    const auth = await authenticate(c.req.raw, verify)
    if (auth instanceof Response) return auth
    c.set('userId', auth.userId)
    return next()
  })
  if (entitlements) for (const path of PAID_ROUTES) app.use(path, requireEntitlement(entitlements))
  for (const [operationId, op] of Object.entries(userOperations)) {
    app.post(`/${operationId}`, async (c) => {
      const userId = c.get('userId')
      if (!userId) return c.json({ error: 'Sign in required' }, 401)
      const input = op.input.safeParse(await c.req.json().catch(() => null))
      if (!input.success) return c.json({ error: input.error.message }, 400)
      return c.json(op.run(db, input.data as never, userId))
    })
  }
  app.post('/importAppointments', async (c) => {
    const input = ImportInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: input.error.message }, 400)
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (!importer) return c.json({ error: 'Import is not configured' }, 503)
    try {
      const found = await importer(userId, input.data.now)
      return c.json({ found: found.length, added: db.putAppointments(userId, found) })
    } catch (err) {
      console.error('import failed', err)
      return c.json({ error: err instanceof GoogleError ? err.message : 'Could not read Gmail' }, 502)
    }
  })
  app.post('/listCalendar', async (c) => {
    const input = CalendarInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success || input.data.to <= input.data.from) return c.json({ error: 'Bad request' }, 400)
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (!calendar) return c.json({ error: 'Calendar is not configured' }, 503)
    try {
      return c.json(await calendar(userId, input.data.from, input.data.to))
    } catch (err) {
      console.error('calendar failed', err)
      return c.json({ error: err instanceof GoogleError ? err.message : 'Could not read Google Calendar' }, 502)
    }
  })
  if (shared) {
    mountSharing(app, shared, (userId) => db.forgetAppointments(userId))
    mountEntitlement(app, { provider: shared, play, stripe, now })
  }
  return app
}

let sharedDbInstance: Db | undefined

export function sharedDb(): Db {
  sharedDbInstance ??= openDb()
  return sharedDbInstance
}
