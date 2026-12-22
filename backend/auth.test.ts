import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { androidVerifier, authenticate, authenticateLinked, authorize, clerkVerifier, isOAuthAccessToken } from './auth'
import type { OAuthTokenChecker } from './auth.model'
import { openDb } from './db'

const verify = async (token: string) => (token === 'good' ? 'user_1' : null)
const req = (authorization?: string) =>
  new Request('http://x/', { method: 'POST', headers: authorization ? { authorization } : {} })

afterEach(() => {
  delete process.env.CLERK_SECRET_KEY
})

describe('authorize', () => {
  it('stays open when sign-in is not configured', async () => {
    expect(await authorize(req())).toBeNull()
  })

  it('rejects a missing or bad token and accepts a good one', async () => {
    expect((await authorize(req(), verify))?.status).toBe(401)
    expect((await authorize(req('Bearer bad'), verify))?.status).toBe(401)
    expect(await authorize(req('Bearer good'), verify)).toBeNull()
  })

  it('protects the backend routes', async () => {
    const app = createApp(openDb(':memory:'), { verify })
    const post = (headers: Record<string, string>) =>
      app.request('/listAppointments', { method: 'POST', headers, body: '{}' })
    expect((await post({})).status).toBe(401)
    expect((await post({ authorization: 'Bearer good' })).status).toBe(200)
  })
})

describe('authenticate on Vercel', () => {
  it('returns 503 without CLERK_SECRET_KEY or an injected verifier', async () => {
    const result = await authenticate(req('Bearer good'), undefined, { isVercel: true })
    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(503)
  })

  it('works with an injected verifier', async () => {
    expect(await authenticate(req('Bearer good'), verify, { isVercel: true })).toEqual({ userId: 'user_1' })
  })

  it('stays open off Vercel without a key', async () => {
    expect(await authenticate(req(), undefined, { isVercel: false })).toEqual({ userId: null })
  })
})

describe('authenticateLinked', () => {
  it('needs a valid linked-app token, with no open mode', async () => {
    expect(await authenticateLinked(req())).toMatchObject({ status: 503 })
    expect(await authenticateLinked(req('Bearer good'), verify)).toEqual({ userId: 'user_1' })
    expect((await authenticateLinked(req('Bearer bad'), verify)) instanceof Response).toBe(true)
  })
})

const jwt = (header: object) => `${Buffer.from(JSON.stringify(header)).toString('base64url')}.e30.sig`

describe('Android sign-in tokens', () => {
  const ANDROID = 'client_android'
  const checker = (result: { clientId: string; revoked?: boolean; expired?: boolean } | Error): OAuthTokenChecker => ({
    idPOAuthAccessToken: {
      verify: async () => {
        if (result instanceof Error) throw result
        return { subject: 'user_1', revoked: false, expired: false, ...result }
      },
    },
  })

  it('tells OAuth access tokens from session JWTs', () => {
    expect(isOAuthAccessToken('oat_abc')).toBe(true)
    expect(isOAuthAccessToken(jwt({ alg: 'RS256', typ: 'at+jwt' }))).toBe(true)
    expect(isOAuthAccessToken(jwt({ alg: 'RS256', typ: 'JWT' }))).toBe(false)
    expect(isOAuthAccessToken('not a token')).toBe(false)
  })

  it('accepts only tokens Clerk gave the Android app', async () => {
    expect(await androidVerifier(ANDROID, checker({ clientId: ANDROID }))('oat_x')).toBe('user_1')
    expect(await androidVerifier(ANDROID, checker({ clientId: 'client_gemini' }))('oat_x')).toBeNull()
    expect(await androidVerifier(ANDROID, checker({ clientId: ANDROID, revoked: true }))('oat_x')).toBeNull()
    expect(await androidVerifier(ANDROID, checker({ clientId: ANDROID, expired: true }))('oat_x')).toBeNull()
    expect(await androidVerifier(ANDROID, checker(new Error('not found')))('oat_x')).toBeNull()
  })

  it('refuses OAuth tokens as sessions when no Android client is set', async () => {
    expect(await clerkVerifier('sk_test_x', undefined)('oat_abc')).toBeNull()
  })
})
