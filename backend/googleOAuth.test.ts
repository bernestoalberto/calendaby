import { describe, expect, it } from 'vitest'
import { createApp } from './app.js'
import { openDb } from './db.js'
import { googleAccessToken } from './gmail.js'
import {
  exchangeGoogleAuthCode,
  googleOAuthConfigFromEnv,
  isAllowedRedirectUri,
  NATIVE_OAUTH_REDIRECT_URI,
  refreshGoogleAccessToken,
} from './googleOAuth.js'
import { GoogleError, InvalidGoogleGrantError } from './googleOAuth.model.js'
import { openShared } from './household.js'

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>): typeof fetch {
  return ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    return Promise.resolve(handler(url, init))
  }) as typeof fetch
}

describe('googleOAuthConfigFromEnv', () => {
  it('returns undefined when GOOGLE_OAUTH_CLIENT_ID is unset', () => {
    expect(googleOAuthConfigFromEnv({})).toBeUndefined()
    expect(googleOAuthConfigFromEnv({ GOOGLE_OAUTH_CLIENT_ID: '  ' })).toBeUndefined()
  })

  it('reads clientId and optional clientSecret', () => {
    expect(googleOAuthConfigFromEnv({ GOOGLE_OAUTH_CLIENT_ID: 'cid-1' })).toEqual({ clientId: 'cid-1' })
    expect(googleOAuthConfigFromEnv({ GOOGLE_OAUTH_CLIENT_ID: 'cid-1', GOOGLE_OAUTH_CLIENT_SECRET: 'sec-1' })).toEqual({
      clientId: 'cid-1',
      clientSecret: 'sec-1',
    })
  })
})

describe('isAllowedRedirectUri', () => {
  it('accepts only the native app scheme callback', () => {
    expect(isAllowedRedirectUri(NATIVE_OAUTH_REDIRECT_URI)).toBe(true)
    expect(isAllowedRedirectUri('com.eabonet.calendaby://oauth2redirect')).toBe(true)
    expect(isAllowedRedirectUri('https://evil.example/cb')).toBe(false)
  })
})

describe('exchangeGoogleAuthCode and refreshGoogleAccessToken', () => {
  const config = { clientId: 'cid-1' }

  it('exchanges a code for tokens and fetches the user email', async () => {
    const fetchImpl = fakeFetch((url) => {
      if (url.includes('oauth2.googleapis.com/token')) {
        return Response.json({
          access_token: 'access-1',
          refresh_token: 'refresh-1',
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
        })
      }
      return Response.json({ email: 'parent@example.com' })
    })
    const res = await exchangeGoogleAuthCode(
      config,
      { code: 'auth-code', codeVerifier: 'v'.repeat(43), redirectUri: NATIVE_OAUTH_REDIRECT_URI },
      fetchImpl,
    )
    expect(res).toEqual({
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      scopes: 'https://www.googleapis.com/auth/gmail.readonly',
      email: 'parent@example.com',
    })
  })

  it('rejects when Google omits refresh_token', async () => {
    const fetchImpl = fakeFetch(() => Response.json({ access_token: 'access-1' }))
    await expect(
      exchangeGoogleAuthCode(
        config,
        { code: 'auth-code', codeVerifier: 'v'.repeat(43), redirectUri: NATIVE_OAUTH_REDIRECT_URI },
        fetchImpl,
      ),
    ).rejects.toThrow(GoogleError)
  })

  it('throws InvalidGoogleGrantError when refresh token is revoked', async () => {
    const fetchImpl = fakeFetch(() => Response.json({ error: 'invalid_grant' }, { status: 400 }))
    await expect(refreshGoogleAccessToken(config, 'bad-refresh', fetchImpl)).rejects.toThrow(InvalidGoogleGrantError)
  })
})

describe('Google OAuth backend routes and SharedStore token persistence', () => {
  it('exchanges, reports status, resolves googleAccessToken, and disconnects for an Android device user', async () => {
    const store = await openShared({ url: ':memory:' })
    const shared = () => Promise.resolve(store)
    const oauthConfig = { clientId: 'cid-android' }
    const oauthFetch = fakeFetch((url) => {
      if (url.includes('oauth2.googleapis.com/token')) {
        return Response.json({
          access_token: 'access-initial',
          refresh_token: 'refresh-saved',
          scope: 'https://www.googleapis.com/auth/gmail.readonly',
        })
      }
      return Response.json({ email: 'dad@example.com' })
    })
    const app = createApp(openDb(), {
      verify: async (t) => (t === 'dev-user' ? 'dev_android_1' : null),
      shared,
      googleOAuth: oauthConfig,
      oauthFetch,
    })

    const post = (path: string, body: unknown) =>
      app.fetch(
        new Request(`http://localhost/${path}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer dev-user' },
          body: JSON.stringify(body),
        }),
      )

    const cfgRes = await (await post('googleOAuthConfig', {})).json()
    expect(cfgRes.enabled).toBe(true)
    expect(cfgRes.clientId).toBe('cid-android')

    expect(await (await post('googleStatus', {})).json()).toEqual({ connected: false, scopes: [] })

    const exRes = await post('exchangeGoogleCode', {
      code: 'code-123',
      codeVerifier: 'v'.repeat(43),
      redirectUri: NATIVE_OAUTH_REDIRECT_URI,
    })
    expect(exRes.status).toBe(200)
    expect(await exRes.json()).toEqual({
      connected: true,
      email: 'dad@example.com',
      scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    })

    expect(await (await post('googleStatus', {})).json()).toEqual({
      connected: true,
      email: 'dad@example.com',
      scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    })

    const token = await googleAccessToken('dev_android_1', {
      shared,
      oauthConfig,
      fetchImpl: fakeFetch(() => Response.json({ access_token: 'access-refreshed' })),
    })
    expect(token).toBe('access-refreshed')

    await post('disconnectGoogle', {})
    expect(await (await post('googleStatus', {})).json()).toEqual({ connected: false, scopes: [] })
  })
})
