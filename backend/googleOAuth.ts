import { z } from 'zod'
import {
  GoogleError,
  GoogleStatusError,
  InvalidGoogleGrantError,
  type ExchangeCodeParams,
  type ExchangedGoogleToken,
  type GoogleOAuthConfig,
} from './googleOAuth.model.js'

const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
const CALENDAR_READONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
const EMAIL_SCOPE = 'https://www.googleapis.com/auth/userinfo.email'
export const GOOGLE_SCOPES = [GMAIL_READONLY_SCOPE, CALENDAR_READONLY_SCOPE, EMAIL_SCOPE] as const

/** A Google web client accepts only https redirects; api/google-callback.ts hands the code to the app. */
export const GOOGLE_REDIRECT_URI = 'https://calendaby.vercel.app/api/google-callback'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo'

const ExchangeResponse = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
})

const RefreshResponse = z.object({
  access_token: z.string().min(1),
})

const TokenErrorResponse = z.object({
  error: z.string().optional(),
})

const UserInfoResponse = z.object({
  email: z.email().optional(),
})

export function googleOAuthConfigFromEnv(env: Record<string, string | undefined> = process.env): GoogleOAuthConfig | undefined {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim()
  if (!clientId) return undefined
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim()
  return clientSecret ? { clientId, clientSecret } : { clientId }
}

export function isAllowedRedirectUri(uri: string): boolean {
  return uri === GOOGLE_REDIRECT_URI
}

async function fetchEmail(accessToken: string, fetchImpl: typeof fetch): Promise<string> {
  try {
    const res = await fetchImpl(USERINFO_URL, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) return ''
    const parsed = UserInfoResponse.safeParse(await res.json())
    return parsed.success && parsed.data.email ? parsed.data.email : ''
  } catch {
    return ''
  }
}

function buildTokenBody(config: GoogleOAuthConfig, extra: Record<string, string>): URLSearchParams {
  const params = new URLSearchParams({ client_id: config.clientId, ...extra })
  if (config.clientSecret) params.set('client_secret', config.clientSecret)
  return params
}

export async function exchangeGoogleAuthCode(
  config: GoogleOAuthConfig,
  { code, codeVerifier, redirectUri }: ExchangeCodeParams,
  fetchImpl: typeof fetch = fetch,
): Promise<ExchangedGoogleToken> {
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: buildTokenBody(config, {
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  })
  if (!res.ok) throw new GoogleError('Could not connect your Google account. Please try again.', res.status)
  const parsed = ExchangeResponse.safeParse(await res.json())
  if (!parsed.success) throw new GoogleError('Google returned an unexpected response. Please try again.')
  if (!parsed.data.refresh_token) {
    throw new GoogleError('Google did not grant offline access. Please try again and allow all requested permissions.')
  }
  const email = await fetchEmail(parsed.data.access_token, fetchImpl)
  return {
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token,
    scopes: parsed.data.scope ?? GOOGLE_SCOPES.join(' '),
    email,
  }
}

export async function refreshGoogleAccessToken(
  config: GoogleOAuthConfig,
  refreshToken: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const res = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: buildTokenBody(config, {
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  })
  if (res.status === 400 || res.status === 401) {
    const errBody = TokenErrorResponse.safeParse(await res.json().catch(() => null))
    if (errBody.success && errBody.data.error === 'invalid_grant') {
      throw new InvalidGoogleGrantError('Google access expired. Connect Gmail again.', res.status)
    }
    throw new GoogleError('Google access expired. Connect Gmail again.', res.status)
  }
  if (!res.ok) throw new GoogleStatusError(`Google token refresh returned ${res.status}`, res.status)
  const parsed = RefreshResponse.safeParse(await res.json())
  if (!parsed.success) throw new Error('Google token refresh returned an invalid payload')
  return parsed.data.access_token
}
