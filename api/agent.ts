import { apiKey, runAgent } from '../agent/agent.js'
import { googleFor } from '../agent/google.js'
import { authenticate } from '../backend/auth.js'
import { verifyHumanRequest } from '../backend/botid.js'
import { sharedDb } from '../backend/app.js'
import { errorSummary } from '../backend/errorSummary.js'
import { entitlementsFrom, paywallDisabled } from '../backend/entitlement.js'
import { playConfigFromEnv } from '../backend/play.js'
import { stripeConfigFromEnv } from '../backend/stripe.js'
import { sharedStore } from '../backend/sharedStore.js'
import { isAllowedOrigin } from '../backend/origins.js'
import { AgentRequest, AgentResponse } from '../src/agents/remote.js'

function corsHeaders(origin: string | null, requestUrl: string): Record<string, string> {
  if (origin && isAllowedOrigin(origin, requestUrl, process.env.AGENT_ALLOWED_ORIGIN)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    }
  }
  return {}
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: corsHeaders(request.headers.get('origin'), request.url) })
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get('origin')
  const headers = corsHeaders(origin, request.url)

  if (!apiKey()) {
    return Response.json({ error: 'Agent is not configured' }, { status: 503, headers })
  }

  const allowed = process.env.AGENT_ALLOWED_ORIGIN
  if (allowed && !isAllowedOrigin(origin, request.url, allowed)) {
    return Response.json({ error: 'Forbidden' }, { status: 403, headers })
  }

  if (!(await verifyHumanRequest(request))) {
    return Response.json({ error: 'Access denied' }, { status: 403, headers })
  }

  const auth = await authenticate(request)
  if (auth instanceof Response) {
    return new Response(auth.body, { status: auth.status, headers: { ...headers, 'content-type': 'application/json' } })
  }

  // The assistant is a paid feature. Not gated until Play is configured, nor for a signed-out user (local dev).
  if (auth.userId && !paywallDisabled() && (playConfigFromEnv() || stripeConfigFromEnv())) {
    try {
      if (!(await entitlementsFrom(sharedStore).isEntitled(auth.userId))) {
        return Response.json({ error: 'Subscription required' }, { status: 402, headers })
      }
    } catch (err) {
      console.error('entitlement check failed', err)
      return Response.json({ error: 'Could not check the subscription' }, { status: 503, headers })
    }
  }

  const parsed = AgentRequest.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return Response.json({ error: 'Bad request' }, { status: 400, headers })

  try {
    return Response.json(AgentResponse.parse(await runAgent(parsed.data, sharedDb(), undefined, auth.userId ? googleFor(auth.userId) : undefined)), { headers })
  } catch (err) {
    console.error('agent failed', errorSummary(err))
    return Response.json({ error: 'Agent unavailable' }, { status: 502, headers })
  }
}
