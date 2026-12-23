import { Browser } from '@capacitor/browser'
import { CapacitorHttp } from '@capacitor/core'
import {
  nativeSessionSchema,
  pendingSignInSchema,
  tokenResponseSchema,
  userInfoSchema,
  type NativeHttp,
  type NativeSession,
  type NativeSignInConfig,
} from './nativeSignIn.model'
import { randomBase64Url, sha256Base64Url } from './pkce'

/** Clerk accepts only web redirect addresses; this page (api/signin-callback.ts) hands the code back by APP_RETURN_URI. */
export const SIGN_IN_REDIRECT_URI = 'https://calendaby.vercel.app/api/signin-callback'
export const APP_RETURN_URI = 'com.eabonet.calendaby:/clerk-callback'
const SCOPES = 'openid profile email offline_access'
const SESSION_KEY = 'calendaby.nativeSession'
const PENDING_KEY = 'calendaby.pendingSignIn'
const REFRESH_MARGIN_MS = 60_000
const LOCAL_ID_BYTES = 16
const PUBLISHABLE_KEY = /^pk_(test|live)_([A-Za-z0-9+/=_-]+)$/

const capacitorHttp: NativeHttp = {
  postForm: (url, form) =>
    CapacitorHttp.post({ url, headers: { 'content-type': 'application/x-www-form-urlencoded' }, data: form }),
  getJson: (url, accessToken) => CapacitorHttp.get({ url, headers: { authorization: `Bearer ${accessToken}` } }),
}

/** Clerk's Frontend API, which the publishable key encodes as base64 of "<host>$". */
export function clerkFrontendApi(publishableKey: string | undefined): string | undefined {
  const encoded = PUBLISHABLE_KEY.exec(publishableKey ?? '')?.[2]
  if (!encoded) return undefined
  const host = atob(encoded)
  return host.endsWith('$') && host.length > 1 ? `https://${host.slice(0, -1)}` : undefined
}

export function nativeSignInConfig(publishableKey: string | undefined, clientId: string | undefined): NativeSignInConfig | undefined {
  const frontendApi = clerkFrontendApi(publishableKey)
  return frontendApi && clientId ? { frontendApi, clientId } : undefined
}

const listeners = new Set<() => void>()
let cached: NativeSession | undefined
let cacheRead = false

/** Which account the sign-in belongs to. Sign-ins stored before `sub` was kept have only the email. */
export function nativeAccountId(session: NativeSession): string | undefined {
  return session.sub || session.email || session.localId
}

/** The profile is read only at sign-in, so a session without one needs its own id to keep its saved data across restarts. */
function withAccountId(session: NativeSession): NativeSession {
  return nativeAccountId(session) ? session : { ...session, localId: randomBase64Url(LOCAL_ID_BYTES) }
}

function readSession(): NativeSession | undefined {
  const parsed = nativeSessionSchema.safeParse(JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null'))
  if (!parsed.success) return undefined
  const session = withAccountId(parsed.data)
  if (session !== parsed.data) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

function saveSession(session: NativeSession | undefined): void {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
  else localStorage.removeItem(SESSION_KEY)
  cached = session
  cacheRead = true
  for (const listener of listeners) listener()
}

/** The stored sign-in, or undefined when signed out. Stable between changes, for useSyncExternalStore. */
export function currentNativeSession(): NativeSession | undefined {
  if (!cacheRead) {
    cached = readSession()
    cacheRead = true
  }
  return cached
}

export function subscribeNativeSession(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Opens Clerk's sign-in page in the system browser, where Google allows sign-in; Clerk sends the parent back by deep link. */
export async function startNativeSignIn(
  config: NativeSignInConfig,
  openBrowser: (url: string) => Promise<void> = (url) => Browser.open({ url }),
): Promise<void> {
  const codeVerifier = randomBase64Url(32)
  const state = randomBase64Url(16)
  localStorage.setItem(PENDING_KEY, JSON.stringify({ codeVerifier, state }))
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: SIGN_IN_REDIRECT_URI,
    response_type: 'code',
    scope: SCOPES,
    code_challenge: await sha256Base64Url(codeVerifier),
    code_challenge_method: 'S256',
    state,
  })
  await openBrowser(`${config.frontendApi}/oauth/authorize?${params.toString()}`)
}

export function isSignInCallback(rawUrl: string): boolean {
  return rawUrl.startsWith(APP_RETURN_URI) || rawUrl.startsWith('com.eabonet.calendaby://clerk-callback')
}

function tokensFrom(data: unknown, now: number) {
  const tokens = tokenResponseSchema.parse(data)
  return { accessToken: tokens.access_token, refreshToken: tokens.refresh_token, expiresAt: now + tokens.expires_in * 1000 }
}

/** Trades the code from the deep link for tokens and stores the sign-in. */
export async function finishNativeSignIn(
  config: NativeSignInConfig,
  rawUrl: string,
  http: NativeHttp = capacitorHttp,
  now = Date.now(),
): Promise<NativeSession> {
  const url = new URL(rawUrl)
  const pending = pendingSignInSchema.safeParse(JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null'))
  localStorage.removeItem(PENDING_KEY)
  const error = url.searchParams.get('error')
  if (error) throw new Error(error === 'access_denied' ? 'Sign-in was cancelled.' : `Sign-in failed (${error}).`)
  const code = url.searchParams.get('code')
  if (!pending.success || !code || url.searchParams.get('state') !== pending.data.state) {
    throw new Error('Sign-in could not be verified. Please try again.')
  }
  const reply = await http.postForm(`${config.frontendApi}/oauth/token`, {
    grant_type: 'authorization_code',
    client_id: config.clientId,
    code,
    redirect_uri: SIGN_IN_REDIRECT_URI,
    code_verifier: pending.data.codeVerifier,
  })
  if (reply.status !== 200) throw new Error(`Sign-in failed (${reply.status}).`)
  const tokens = tokensFrom(reply.data, now)
  const info = await http.getJson(`${config.frontendApi}/oauth/userinfo`, tokens.accessToken)
  const user = userInfoSchema.safeParse(info.data)
  const profile = info.status === 200 && user.success ? { sub: user.data.sub, name: user.data.given_name ?? user.data.name, email: user.data.email } : {}
  const session = withAccountId({ ...tokens, ...profile })
  saveSession(session)
  return session
}

let refreshing: Promise<string> | undefined

async function refresh(config: NativeSignInConfig, session: NativeSession, http: NativeHttp, now: number): Promise<string> {
  const reply = await http.postForm(`${config.frontendApi}/oauth/token`, {
    grant_type: 'refresh_token',
    client_id: config.clientId,
    refresh_token: session.refreshToken,
  })
  // 400 and 401 mean the sign-in was revoked or replaced; anything else (offline, 5xx) keeps it for the next try.
  if (reply.status === 400 || reply.status === 401) {
    saveSession(undefined)
    throw new Error('Signed out')
  }
  if (reply.status !== 200) throw new Error(`Could not refresh sign-in (${reply.status}).`)
  const next = { ...session, ...tokensFrom(reply.data, now) }
  saveSession(next)
  return next.accessToken
}

/** A current access token, refreshed shortly before it expires. Only one refresh runs at a time: Clerk rotates refresh tokens. */
export function nativeAccessToken(config: NativeSignInConfig, http: NativeHttp = capacitorHttp, now = Date.now()): Promise<string | null> {
  const session = currentNativeSession()
  if (!session) return Promise.resolve(null)
  if (session.expiresAt - REFRESH_MARGIN_MS > now) return Promise.resolve(session.accessToken)
  refreshing ??= refresh(config, session, http, now).finally(() => {
    refreshing = undefined
  })
  return refreshing
}

/** Forgets the sign-in on this phone and asks Clerk to revoke it; the phone is signed out even if Clerk can't be reached. */
export async function signOutNative(config: NativeSignInConfig, http: NativeHttp = capacitorHttp): Promise<void> {
  const session = currentNativeSession()
  saveSession(undefined)
  if (!session) return
  await http
    .postForm(`${config.frontendApi}/oauth/token/revoke`, { client_id: config.clientId, token: session.refreshToken })
    .catch(() => undefined)
}
