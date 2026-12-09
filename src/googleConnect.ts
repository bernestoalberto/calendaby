import { App as CapacitorApp } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { callBackend } from './agents/remote'
import type { GoogleConnectionResult, PendingOAuth } from './googleConnect.model'

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly'
export const CALENDAR_READONLY_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'
export const NATIVE_OAUTH_REDIRECT_URI = 'com.eabonet.calendaby:/oauth2redirect'

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const PENDING_OAUTH_KEY = 'calendaby.pendingGoogleOAuth'

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCodePoint(b)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

function randomBase64Url(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return toBase64Url(bytes)
}

async function sha256Base64Url(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return toBase64Url(new Uint8Array(digest))
}

function isOAuthCallbackUrl(rawUrl: string): boolean {
  return rawUrl.startsWith(NATIVE_OAUTH_REDIRECT_URI) || rawUrl.startsWith('com.eabonet.calendaby://oauth2redirect')
}

export async function startNativeGoogleOAuth(
  openBrowser: (url: string) => Promise<void> = (url) => Browser.open({ url }),
): Promise<void> {
  const config = await callBackend<{ enabled: boolean; clientId?: string; scopes: string[] }>('googleOAuthConfig', {})
  if (!config.enabled || !config.clientId) {
    throw new Error('Google sign-in is not configured on the server yet.')
  }
  const codeVerifier = randomBase64Url(32)
  const state = randomBase64Url(16)
  const codeChallenge = await sha256Base64Url(codeVerifier)
  sessionStorage.setItem(PENDING_OAUTH_KEY, JSON.stringify({ codeVerifier, state } satisfies PendingOAuth))
  const params = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: NATIVE_OAUTH_REDIRECT_URI,
    response_type: 'code',
    scope: config.scopes.join(' '),
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
  })
  await openBrowser(`${GOOGLE_AUTH_URL}?${params.toString()}`)
}

export async function handleNativeGoogleCallback(rawUrl: string): Promise<GoogleConnectionResult | undefined> {
  if (!isOAuthCallbackUrl(rawUrl)) return undefined
  await Browser.close().catch(() => undefined)
  const parsed = new URL(rawUrl)
  const error = parsed.searchParams.get('error')
  const rawPending = sessionStorage.getItem(PENDING_OAUTH_KEY)
  sessionStorage.removeItem(PENDING_OAUTH_KEY)
  if (error) {
    throw new Error(error === 'access_denied' ? 'Google access was cancelled.' : `Google sign-in failed (${error}).`)
  }
  if (!rawPending) throw new Error('Google sign-in session expired. Please try again.')
  const pending = JSON.parse(rawPending) as PendingOAuth
  const state = parsed.searchParams.get('state')
  const code = parsed.searchParams.get('code')
  if (!state || state !== pending.state || !code) {
    throw new Error('Google sign-in could not be verified. Please try again.')
  }
  return callBackend<GoogleConnectionResult>('exchangeGoogleCode', {
    code,
    codeVerifier: pending.codeVerifier,
    redirectUri: NATIVE_OAUTH_REDIRECT_URI,
  })
}

export function watchNativeGoogleOAuth(
  onConnected: (result: GoogleConnectionResult) => void,
  onError: (err: unknown) => void,
): () => void {
  if (!Capacitor.isNativePlatform()) return () => undefined
  let removed = false
  let handle: { remove: () => Promise<void> } | undefined
  void CapacitorApp.addListener('appUrlOpen', ({ url }) => {
    void handleNativeGoogleCallback(url)
      .then((res) => {
        if (res && !removed) onConnected(res)
      })
      .catch((err) => {
        if (!removed) onError(err)
      })
  }).then((h) => {
    if (removed) void h.remove()
    else handle = h
  })
  return () => {
    removed = true
    void handle?.remove()
  }
}
