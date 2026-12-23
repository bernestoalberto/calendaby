import { waitUntil } from '@vercel/functions'
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { gmailImporter } from '../../agent/appointments.js'
import { followUpSuggesterFromEnv } from '../../agent/followUps.js'
import { createApp, sharedDb } from '../../backend/app.js'
import { verifyHumanRequest } from '../../backend/botid.js'
import { userCalendar } from '../../backend/calendar.js'
import { entitlementsFrom, paywallDisabled } from '../../backend/entitlement.js'
import { createFeedbackNotifier } from '../../backend/feedbackEmail.js'
import { googlePlayClient, playConfigFromEnv } from '../../backend/play.js'
import { sharedStore } from '../../backend/sharedStore.js'
import { stripeClient, stripeConfigFromEnv } from '../../backend/stripe.js'
import { isAllowedOrigin } from '../../backend/origins.js'

// Same origins as api/agent.ts: the web app, plus the Capacitor shells that call us cross-origin.

function handler() {
  const root = new Hono()
  root.use(
    '*',
    cors({
      origin: (origin, c) => (isAllowedOrigin(origin, c.req.url, process.env.AGENT_ALLOWED_ORIGIN) ? origin : null),
      allowMethods: ['POST', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization'],
    }),
  )
  // route() mounts under the prefix; basePath() would not re-prefix routes createApp already registered (404).
  // Without PLAY_* or STRIPE_* settings nothing is gated and the subscription routes answer 503.
  const playConfig = playConfigFromEnv()
  const play = playConfig && googlePlayClient(playConfig)
  const stripeConfig = stripeConfigFromEnv()
  const stripe = stripeConfig && stripeClient(stripeConfig)
  const entitlements = !paywallDisabled() && (play || stripe) ? entitlementsFrom(sharedStore) : undefined
  const notifyFeedback = createFeedbackNotifier({ env: process.env, fetch, defer: waitUntil })
  root.route('/api/backend', createApp(sharedDb(), { importer: gmailImporter, suggester: followUpSuggesterFromEnv(), calendar: userCalendar, shared: sharedStore, notifyFeedback, entitlements, play, stripe }))
  return root
}

// Vercel calls these with a standard Request; hono/vercel's handle() did only this and is deprecated.
export const POST = async (request: Request) => {
  if (!(await verifyHumanRequest(request))) {
    const allowedOrigin = isAllowedOrigin(request.headers.get('origin'), request.url, process.env.AGENT_ALLOWED_ORIGIN)
      ? request.headers.get('origin')
      : null
    const headers: Record<string, string> = allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}
    return Response.json({ error: 'Access denied' }, { status: 403, headers })
  }
  return handler().fetch(request)
}
export const OPTIONS = (request: Request) => handler().fetch(request)
