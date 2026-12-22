import { checkBotId } from 'botid/server'
import { bearerToken, defaultVerifier, isDeviceToken } from './auth.js'
import type { Verifier } from './auth.model.js'
import type { BotIdGuardDeps } from './botid.model.js'
import { isNativeOrigin } from './origins.js'

const ORIGIN_HEADER = 'origin'
const BOTID_CHECK_LEVEL = 'basic'

function parseExtraAllowedHosts(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined
  const hosts = raw
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean)
  return hosts.length > 0 ? hosts : undefined
}

function requestHeaders(request: Request): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [key, value] of request.headers.entries()) {
    headers[key] = value
  }
  return headers
}

/**
 * The Clerk user id of a native app request carrying a verified session JWT, or its device token, or null.
 * The Origin header is forgeable; the JWT or the 256-bit device token is what protects the skip.
 */
async function verifiedNativeUserId(request: Request, verify: Verifier | undefined): Promise<string | null> {
  if (!verify || !isNativeOrigin(request.headers.get(ORIGIN_HEADER))) return null
  const token = bearerToken(request)
  if (!token) return null
  // Temporary until Android Clerk sign-in ships: the app can't send the BotID header, so its device token stands in.
  if (isDeviceToken(token)) return token
  try {
    return await verify(token)
  } catch (err) {
    console.error('Native session verification failed', err)
    return null
  }
}

async function passesBotId(request: Request, deps: BotIdGuardDeps): Promise<boolean> {
  const extraAllowedHosts = deps.extraAllowedHosts ?? parseExtraAllowedHosts(process.env.BOTID_EXTRA_ALLOWED_HOSTS)
  const check = deps.check ?? checkBotId
  try {
    const verdict = await check({
      advancedOptions: {
        checkLevel: BOTID_CHECK_LEVEL,
        headers: requestHeaders(request),
        ...(extraAllowedHosts ? { extraAllowedHosts } : {}),
      },
    })
    return !verdict.isBot || verdict.bypassed
  } catch (err) {
    console.error('BotID verification failed', err)
    return false
  }
}

/**
 * Verifies a request with Vercel BotID when running on Vercel. A native app origin with a verified Clerk session JWT
 * or an Android device token skips BotID, because the app cannot send the BotID header cross-origin.
 * Returns `true` outside Vercel (local dev, self-hosted Node, and Vitest) so those environments work without OIDC.
 */
export async function verifyHumanRequest(request: Request, deps: BotIdGuardDeps = {}): Promise<boolean> {
  const isVercel = deps.isVercel ?? Boolean(process.env.VERCEL)
  if (!isVercel) return true

  const nativeUserId = await verifiedNativeUserId(request, deps.verify ?? defaultVerifier())
  if (nativeUserId) return true
  return passesBotId(request, deps)
}
