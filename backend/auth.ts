import { createClerkClient, verifyToken } from '@clerk/backend'
import type { AuthDeps, AuthResult, OAuthTokenChecker, Verifier } from './auth.model.js'

const OAUTH_TOKEN_PREFIX = 'oat_'
const OAUTH_JWT_TYPES = new Set(['at+jwt', 'application/at+jwt'])
const BEARER_PATTERN = /^Bearer (.+)$/
const AUTHORIZATION_HEADER = 'authorization'
const HTTP_UNAUTHORIZED = 401
const HTTP_SERVICE_UNAVAILABLE = 503
const SIGN_IN_REQUIRED_MESSAGE = 'Sign in required'
const SIGN_IN_NOT_CONFIGURED_MESSAGE = 'Sign-in is not configured'

/** The token of an `Authorization: Bearer <token>` header, or undefined. */
export function bearerToken(request: Request): string | undefined {
  return BEARER_PATTERN.exec(request.headers.get(AUTHORIZATION_HEADER) ?? '')?.[1]
}

function sessionVerifier(secretKey: string): Verifier {
  return async (token) => {
    try {
      const claims = await verifyToken(token, { secretKey })
      return claims.sub
    } catch {
      return null
    }
  }
}

/** Clerk OAuth access tokens are opaque (oat_) or JWTs typed at+jwt; session JWTs are neither. */
export function isOAuthAccessToken(token: string): boolean {
  if (token.startsWith(OAUTH_TOKEN_PREFIX)) return true
  try {
    const header: unknown = JSON.parse(Buffer.from(token.split('.')[0] ?? '', 'base64url').toString('utf8'))
    return typeof header === 'object' && header !== null && 'typ' in header && OAUTH_JWT_TYPES.has(String(header.typ))
  } catch {
    // Not a JWT at all.
    return false
  }
}

/** The Android app signs in as the Clerk OAuth application CLERK_ANDROID_CLIENT_ID; tokens Clerk gave any other client are refused. */
export function androidVerifier(clientId: string, clerk: OAuthTokenChecker): Verifier {
  return async (token) => {
    try {
      const access = await clerk.idPOAuthAccessToken.verify(token)
      return access.clientId === clientId && !access.revoked && !access.expired ? access.subject : null
    } catch {
      return null
    }
  }
}

/** Accepts a web session JWT, or an Android access token when CLERK_ANDROID_CLIENT_ID is set. */
export function clerkVerifier(secretKey: string, androidClientId: string | undefined): Verifier {
  const session = sessionVerifier(secretKey)
  const android = androidClientId ? androidVerifier(androidClientId, createClerkClient({ secretKey })) : undefined
  return (token) => (android && isOAuthAccessToken(token) ? android(token) : session(token))
}

/** The Clerk verifier built from CLERK_SECRET_KEY, or undefined when sign-in is not configured. */
export function defaultVerifier(): Verifier | undefined {
  const secretKey = process.env.CLERK_SECRET_KEY
  return secretKey ? clerkVerifier(secretKey, process.env.CLERK_ANDROID_CLIENT_ID || undefined) : undefined
}

/**
 * The signed-in user, or the 401/503 to return.
 * With no CLERK_SECRET_KEY the API stays open off Vercel (local dev and tests) and userId is null. On Vercel a missing
 * key is a misconfiguration, so every request gets 503, before any token is accepted.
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
  if (!check) return { userId: null }
  const token = bearerToken(request)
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
