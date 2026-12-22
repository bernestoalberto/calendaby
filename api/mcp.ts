import { z } from 'zod'
import { authenticateLinked, voiceDevUser } from '../backend/auth.js'
import { mcpChallenge, mcpResource } from '../backend/mcpAuth.js'
import { sharedStore } from '../backend/sharedStore.js'
import { VOICE_SOURCES } from '../backend/voice.js'
import { handleVoiceMcp } from '../backend/voiceMcp.js'

const Via = z.enum(Object.keys(VOICE_SOURCES) as [keyof typeof VOICE_SOURCES]).default('gemini')

// Voice is meant to become a paid feature; it is not gated while it is being tested (owner, 2026-12-22).
export async function POST(request: Request): Promise<Response> {
  const url = new URL(request.url)
  let userId = voiceDevUser()
  if (!userId) {
    // Only Clerk OAuth tokens issued for this endpoint: Gemini signs the parent in through the discovery page.
    const auth = await authenticateLinked(request, undefined, mcpResource(url.origin))
    if (auth instanceof Response) return auth.status === 401 ? mcpChallenge(url.origin) : auth
    userId = auth.userId
  }
  const via = Via.safeParse(url.searchParams.get('via') ?? undefined)
  if (!via.success) return Response.json({ error: 'Unknown assistant' }, { status: 400 })
  return handleVoiceMcp(request, await sharedStore(), { userId, source: via.data })
}

/** Stateless server: no event stream to open and no session to end. */
export function GET(): Response {
  return Response.json({ error: 'Method not allowed' }, { status: 405, headers: { allow: 'POST' } })
}
export const DELETE = GET
