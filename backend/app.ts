import { Hono } from 'hono'
import { z } from 'zod'
import type { CalEvent } from './calendar.js'
import { isBabyVisit, withoutDuplicates } from '../src/domain/appointments.js'
import { authenticate } from './auth.js'
import type { Verifier } from './auth.model.js'
import { mountEntitlement, PAID_ROUTES, requireEntitlement } from './entitlement.js'
import type { Entitlements } from './entitlementTypes.js'
import type { PlayClient } from './playTypes.js'
import type { StripeClient } from './stripe.model.js'
import { openDb, type Db } from './db.js'
import { errorSummary } from './errorSummary.js'
import type { FeedbackNotifier } from './feedbackEmail.model.js'
import { flagCalendarEvents } from './healthTerms.js'
import { mountFollowUps } from './followUps.js'
import type { FollowUpSuggester } from './followUps.model.js'
import { googleConnectionStatus, GoogleError } from './gmail.js'
import type { Importer } from './gmail.model.js'
import { hasGmailConsent, mountGmailConsent } from './gmailConsent.js'
import {
  exchangeGoogleAuthCode,
  GOOGLE_SCOPES,
  googleOAuthConfigFromEnv,
  isAllowedRedirectUri,
} from './googleOAuth.js'
import type { GoogleOAuthConfig } from './googleOAuth.model.js'
import { userOperations } from './operations.js'
import { mountSharing, type Env, type SharedProvider } from './sharing.js'

interface AppOptions {
  verify?: Verifier
  importer?: Importer
  /** Proposes follow-ups from a visit note; left out (no model key), the route answers 503. */
  suggester?: FollowUpSuggester
  calendar?: (userId: string, from: number, to: number) => Promise<CalEvent[]>
  shared?: SharedProvider
  /** Told about each saved feedback message; left out, no email is sent. */
  notifyFeedback?: FeedbackNotifier
  /** When set, the paid routes answer 402 to a signed-in user without a subscription. Left out, nothing is gated. */
  entitlements?: Entitlements
  play?: PlayClient
  stripe?: StripeClient
  /** The clock the subscription routes read. Tests pin it so their expiry dates never go stale. */
  now?: () => number
  /** Direct Google OAuth config for native PKCE flow. Tests inject this to avoid reading env. */
  googleOAuth?: GoogleOAuthConfig
  /** Custom fetch for Google OAuth code exchange in tests. */
  oauthFetch?: typeof fetch
}

const LIST_APPOINTMENTS: keyof typeof userOperations = 'listAppointments'
const EVERYONE_QUERY = 'everyone'
const EVERYONE_ON = '1'

const ImportInput = z.strictObject({ now: z.string().min(1) })
const CalendarInput = z.strictObject({ from: z.number().int().nonnegative(), to: z.number().int().positive() })
const ExchangeGoogleInput = z.strictObject({
  code: z.string().min(1).max(2048),
  codeVerifier: z.string().min(43).max(128),
  redirectUri: z.string().min(1).max(256),
})

export function createApp(
  db: Db,
  { verify, importer, suggester, calendar, shared, notifyFeedback, entitlements, play, stripe, now, googleOAuth, oauthFetch }: AppOptions = {},
) {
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
      const result = op.run(db, input.data as never, userId)
      // An app that does not ask for everyone would show a caregiver's visit as the baby's. Only this route filters:
      // the assistant runs the operation itself and needs every row.
      const babyOnly = operationId === LIST_APPOINTMENTS && c.req.query(EVERYONE_QUERY) !== EVERYONE_ON
      return c.json(babyOnly && Array.isArray(result) ? result.filter(isBabyVisit) : result)
    })
  }
  app.post('/importAppointments', async (c) => {
    const input = ImportInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success) return c.json({ error: input.error.message }, 400)
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (!importer) return c.json({ error: 'Import is not configured' }, 503)
    try {
      // Manual and automatic imports both come through here, so this is the one place that decides on the wider search.
      if (!(await hasGmailConsent(userId, shared))) {
        const found = await importer(userId, input.data.now)
        return c.json({ found: found.length, added: db.putAppointments(userId, found) })
      }
      const storedIds = new Set(db.appointments(userId).map((a) => a.id))
      const found = await importer(userId, input.data.now, { terms: db.listGmailQueryTerms(), storedIds })
      // Read again: another import may have stored the same visit in the meantime.
      const fresh = withoutDuplicates(found, db.appointments(userId))
      return c.json({ found: found.length, added: db.putAppointments(userId, fresh) })
    } catch (err) {
      console.error('import failed', errorSummary(err))
      return c.json({ error: err instanceof GoogleError ? err.message : 'Could not read Gmail' }, 502)
    }
  })
  mountFollowUps(app, suggester)
  app.post('/listCalendar', async (c) => {
    const input = CalendarInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success || input.data.to <= input.data.from) return c.json({ error: 'Bad request' }, 400)
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (!calendar) return c.json({ error: 'Calendar is not configured' }, 503)
    try {
      const events = await calendar(userId, input.data.from, input.data.to)
      return c.json(flagCalendarEvents(db.listHealthTerms(), events))
    } catch (err) {
      console.error('calendar failed', errorSummary(err))
      return c.json({ error: err instanceof GoogleError ? err.message : 'Could not read Google Calendar' }, 502)
    }
  })
  app.post('/googleOAuthConfig', (c) => {
    const config = googleOAuth ?? googleOAuthConfigFromEnv()
    return c.json({
      enabled: Boolean(config),
      ...(config ? { clientId: config.clientId } : {}),
      scopes: [...GOOGLE_SCOPES],
    })
  })
  app.post('/googleStatus', async (c) => {
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    return c.json(await googleConnectionStatus(userId, { shared }))
  })
  app.post('/exchangeGoogleCode', async (c) => {
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (!shared) return c.json({ error: 'Sharing is not configured' }, 503)
    const config = googleOAuth ?? googleOAuthConfigFromEnv()
    if (!config) return c.json({ error: 'Google OAuth is not configured on the server' }, 503)
    const input = ExchangeGoogleInput.safeParse(await c.req.json().catch(() => null))
    if (!input.success || !isAllowedRedirectUri(input.data.redirectUri)) {
      return c.json({ error: 'Invalid Google OAuth callback' }, 400)
    }
    try {
      const token = await exchangeGoogleAuthCode(config, input.data, oauthFetch)
      const store = await shared()
      await store.saveGoogleToken(userId, {
        refreshToken: token.refreshToken,
        scopes: token.scopes,
        email: token.email,
      })
      return c.json({
        connected: true,
        ...(token.email ? { email: token.email } : {}),
        scopes: token.scopes.split(/\s+/).filter(Boolean),
      })
    } catch (err) {
      return c.json({ error: err instanceof GoogleError ? err.message : 'Could not connect Google' }, 502)
    }
  })
  app.post('/disconnectGoogle', async (c) => {
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    if (shared) {
      const store = await shared()
      // Consent goes first: if a step fails, the request fails and the wider search is never left on after a disconnect.
      await store.removeGmailConsent(userId)
      await store.deleteGoogleToken(userId)
    }
    return c.json({ disconnected: true })
  })
  if (shared) {
    mountSharing(app, shared, (userId) => db.forgetAppointments(userId), notifyFeedback)
    mountGmailConsent(app, shared)
    mountEntitlement(app, { provider: shared, play, stripe, now })
  }
  return app
}

let sharedDbInstance: Db | undefined

export function sharedDb(): Db {
  sharedDbInstance ??= openDb()
  return sharedDbInstance
}
