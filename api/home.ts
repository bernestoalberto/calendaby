import { authenticateLinked, voiceDevUser } from '../backend/auth.js'
import { homeFulfill, HomeRequest } from '../backend/homeScenes.js'
import { sharedStore } from '../backend/sharedStore.js'

/**
 * Google Home cloud-to-cloud fulfillment for the private speaker scenes (docs/PLAN_VOICE.md, phase 2b). Google sends the
 * Clerk OAuth access token from account linking. Not gated while it is being tested (owner, 2026-12-22).
 */
export async function POST(request: Request): Promise<Response> {
  let userId = voiceDevUser()
  if (!userId) {
    const auth = await authenticateLinked(request)
    if (auth instanceof Response) return auth
    userId = auth.userId
  }
  const body = HomeRequest.safeParse(await request.json().catch(() => undefined))
  if (!body.success) return Response.json({ error: 'Not a Google Home request' }, { status: 400 })
  return Response.json(await homeFulfill(await sharedStore(), userId, body.data))
}
