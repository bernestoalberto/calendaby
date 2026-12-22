import { createHash } from 'node:crypto'
import { createClerkClient, verifyToken } from '@clerk/backend'
import type { AuthDeps, AuthResult, Verifier } from './auth.model.js'

const DEVICE_TOKEN_PATTERN = /^dev_[0-9a-f]{64}$/
const BEARER_PATTERN = /^Bearer (.+)$/
const AUTHORIZATION_HEADER = 'authorization'
const HTTP_UNAUTHORIZED = 401
const HTTP_SERVICE_UNAVAILABLE = 503
const SIGN_IN_REQUIRED_MESSAGE = 'Sign in required'
const SIGN_IN_NOT_CONFIGURED_MESSAGE = 'Sign-in is not configured'

/** Derives a stable, unforgeable user id from a 256-bit Android device bearer token. */
function deviceUserId(token: string): string {
  return `dev_${createHash('sha256').update(token).digest('hex')}`
}

/** The token of an `Authorization: Bearer <token>` header, or undefined. */
export function bearerToken(request: Request): string | undefined {
  return BEARER_PATTERN.exec(request.headers.get(AUTHORIZATION_HEADER) ?? '')?.[1]
}

/** Whether a token is an Android device token rather than a Clerk session JWT. */
export function isDeviceToken(token: string): boolean {
  return DEVICE_TOKEN_PATTERN.test(token)
}

function clerkVerifier(secretKey: string): Verifier {
  return async (token) => {
    try {
      const claims = await verifyToken(token, { secretKey })
      return claims.sub
    } catch {
      return null
    }
  }
}

/** The Clerk verifier built from CLERK_SECRET_KEY, or undefined when sign-in is not configured. */
export function defaultVerifier(): Verifier | undefined {
  const secretKey = process.env.CLERK_SECRET_KEY
  return secretKey ? clerkVerifier(secretKey) : undefined
}

/**
 * The signed-in user, or the 401/503 to return.
 * With no CLERK_SECRET_KEY the API stays open off Vercel (local dev and tests) and userId is null. On Vercel a missing
 * key is a misconfiguration, so every request gets 503, before any token (including dev_ tokens) is accepted.
 */
export async function authenticate(
  request: Request,
  verify?: Verifier,
  deps: AuthDeps = {},
): Promise<Response | AuthResult> {
  const check = verify ?? defaultVerifier()
  const isVercel = deps.isVercel ?? Boolean(process.env.VERCEL)
  if (!check && isVercel) {
    return Response.json({ error: SIGN_IN_NOT_CONFIGURED_MESSAGE }, { status: HTTP_SERVICE_UNAVAILABLE })
  }
  const token = bearerToken(request)
  if (token && isDeviceToken(token)) return { userId: deviceUserId(token) }
  if (!check) return { userId: null }
  const userId = token ? await check(token) : null
  return userId ? { userId } : Response.json({ error: SIGN_IN_REQUIRED_MESSAGE }, { status: HTTP_UNAUTHORIZED })
}

/** Null when the request may proceed, otherwise the 401/503 to return. */
export async function authorize(request: Request, verify?: Verifier): Promise<Response | null> {
  const result = await authenticate(request, verify)
  return result instanceof Response ? result : null
}

/** Off Vercel only: VOICE_DEV_USER_ID stands in for a sign-in, so the voice routes can be tried locally without a token. */
export function voiceDevUser(): string | undefined {
  return process.env.VERCEL ? undefined : process.env.VOICE_DEV_USER_ID || undefined
}

function oauthVerifier(secretKey: string, audience?: string): Verifier {
  const clerk = createClerkClient({ secretKey })
  return async (token) => {
    try {
      const access = await clerk.idPOAuthAccessToken.verify(token, audience ? { audience } : undefined)
      return access.revoked || access.expired ? null : access.subject
    } catch {
      return null
    }
  }
}

/**
 * The user behind an OAuth access token that Clerk issued to a linked assistant (Google Home account linking, Gemini),
 * or the 401/503 to return. `audience` requires the token to be meant for that endpoint. Unlike authenticate, there is
 * no open mode: without CLERK_SECRET_KEY nothing is accepted.
 */
export async function authenticateLinked(request: Request, verify?: Verifier, audience?: string): Promise<Response | { userId: string }> {
  const secretKey = process.env.CLERK_SECRET_KEY
  const check = verify ?? (secretKey ? oauthVerifier(secretKey, audience) : undefined)
  if (!check) return Response.json({ error: SIGN_IN_NOT_CONFIGURED_MESSAGE }, { status: HTTP_SERVICE_UNAVAILABLE })
  const token = bearerToken(request)
  const userId = token ? await check(token) : null
  return userId ? { userId } : Response.json({ error: SIGN_IN_REQUIRED_MESSAGE }, { status: HTTP_UNAUTHORIZED })
}
