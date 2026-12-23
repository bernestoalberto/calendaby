import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nativeSessionSchema, type HttpReply, type NativeHttp } from './nativeSignIn.model'

const storage = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
})

vi.mock('@capacitor/browser', () => ({ Browser: { open: vi.fn(async () => undefined) } }))
vi.mock('@capacitor/core', () => ({ CapacitorHttp: { post: vi.fn(), get: vi.fn() } }))

const {
  clerkFrontendApi,
  currentNativeSession,
  finishNativeSignIn,
  nativeAccessToken,
  nativeAccountId,
  nativeSignInConfig,
  signOutNative,
  startNativeSignIn,
  SIGN_IN_REDIRECT_URI,
  APP_RETURN_URI,
} = await import('./nativeSignIn')

const KEY = `pk_test_${btoa('electric-unicorn-4743.clerk.accounts.dev$')}`
const config = { frontendApi: 'https://electric-unicorn-4743.clerk.accounts.dev', clientId: 'client_android' }
const tokens = (n: number) => ({ access_token: `at_${n}`, refresh_token: `rt_${n}`, expires_in: 3600 })

function fakeHttp(post: (url: string, form: Record<string, string>) => HttpReply) {
  const posts: { url: string; form: Record<string, string> }[] = []
  const http: NativeHttp = {
    postForm: async (url, form) => {
      posts.push({ url, form })
      return post(url, form)
    },
    getJson: async () => ({ status: 200, data: { sub: 'user_a', given_name: 'Ernesto', email: 'dad@example.com' } }),
  }
  return { http, posts }
}

async function signIn(http: NativeHttp, now = 0) {
  let opened = ''
  await startNativeSignIn(config, async (url) => {
    opened = url
  })
  const state = new URL(opened).searchParams.get('state')
  return finishNativeSignIn(config, `${APP_RETURN_URI}?code=c1&state=${state}`, http, now)
}

beforeEach(async () => {
  await signOutNative(config, fakeHttp(() => ({ status: 200, data: {} })).http)
  storage.clear()
})

describe('native sign-in config', () => {
  it('reads the Frontend API from the publishable key', () => {
    expect(clerkFrontendApi(KEY)).toBe(config.frontendApi)
    expect(clerkFrontendApi('sk_test_x')).toBeUndefined()
    expect(nativeSignInConfig(KEY, 'client_android')).toEqual(config)
    expect(nativeSignInConfig(KEY, undefined)).toBeUndefined()
  })
})

describe('native sign-in flow', () => {
  it('opens Clerk with PKCE and the app redirect', async () => {
    let opened = ''
    await startNativeSignIn(config, async (url) => {
      opened = url
    })
    const url = new URL(opened)
    expect(url.origin + url.pathname).toBe(`${config.frontendApi}/oauth/authorize`)
    expect(url.searchParams.get('redirect_uri')).toBe(SIGN_IN_REDIRECT_URI)
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('scope')).toContain('offline_access')
  })

  it('trades the code for tokens and keeps the name', async () => {
    const { http, posts } = fakeHttp(() => ({ status: 200, data: tokens(1) }))
    const session = await signIn(http, 1000)
    expect(posts[0]?.form).toMatchObject({ grant_type: 'authorization_code', code: 'c1', client_id: 'client_android' })
    expect(posts[0]?.form.code_verifier).toBeTruthy()
    expect(posts[0]?.form.redirect_uri).toBe(SIGN_IN_REDIRECT_URI)
    expect(session).toEqual({ accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: 3_601_000, sub: 'user_a', name: 'Ernesto', email: 'dad@example.com' })
    expect(currentNativeSession()).toEqual(session)
  })

  it('still accepts a session stored before account ids were kept', () => {
    const stored = { accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: 1, email: 'dad@example.com' }
    expect(nativeSessionSchema.parse(stored)).toEqual(stored)
  })

  it('refuses a callback whose state does not match', async () => {
    const { http } = fakeHttp(() => ({ status: 200, data: tokens(1) }))
    await startNativeSignIn(config, async () => undefined)
    await expect(finishNativeSignIn(config, `${APP_RETURN_URI}?code=c1&state=forged`, http)).rejects.toThrow('could not be verified')
    expect(currentNativeSession()).toBeUndefined()
  })

  it('says so when the parent cancels', async () => {
    const { http } = fakeHttp(() => ({ status: 200, data: tokens(1) }))
    await expect(finishNativeSignIn(config, `${APP_RETURN_URI}?error=access_denied`, http)).rejects.toThrow('cancelled')
  })
})

describe('native account id', () => {
  const SESSION_KEY = 'calendaby.nativeSession'
  const noProfile = (http: NativeHttp): NativeHttp => ({ ...http, getJson: async () => ({ status: 503, data: {} }) })
  /** A fresh copy of the module, as after an app restart: only what was stored survives. */
  const restart = () => {
    vi.resetModules()
    return import('./nativeSignIn')
  }

  it('is the Clerk id, then the email', () => {
    const session = { accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: 1, email: 'dad@example.com' }
    expect(nativeAccountId({ ...session, sub: 'user_a' })).toBe('user_a')
    expect(nativeAccountId(session)).toBe('dad@example.com')
  })

  it('is kept through refresh and restart when the profile could not be read at sign-in', async () => {
    let n = 1
    const http = noProfile(fakeHttp(() => ({ status: 200, data: tokens(n++) })).http)
    const id = nativeAccountId(await signIn(http, 0))
    expect(id).toBeTruthy()
    expect(await nativeAccessToken(config, http, 4_000_000)).toBe('at_2')
    const refreshed = currentNativeSession()
    expect(refreshed && nativeAccountId(refreshed)).toBe(id)
    const restarted = (await restart()).currentNativeSession()
    expect(restarted && nativeAccountId(restarted)).toBe(id)
  })

  it('differs between sign-ins that have no profile', async () => {
    const http = noProfile(fakeHttp(() => ({ status: 200, data: tokens(1) })).http)
    const first = nativeAccountId(await signIn(http))
    expect(nativeAccountId(await signIn(http))).not.toBe(first)
  })

  it('is given once to a stored session that has none', async () => {
    storage.set(SESSION_KEY, JSON.stringify({ accessToken: 'at_1', refreshToken: 'rt_1', expiresAt: 1 }))
    const first = (await restart()).currentNativeSession()
    expect(first).toMatchObject({ accessToken: 'at_1', refreshToken: 'rt_1' })
    expect(first && nativeAccountId(first)).toBeTruthy()
    expect((await restart()).currentNativeSession()).toEqual(first)
  })
})

describe('native access token', () => {
  it('uses the stored token until shortly before it expires, then refreshes once', async () => {
    let n = 1
    const { http, posts } = fakeHttp(() => ({ status: 200, data: tokens(n++) }))
    await signIn(http, 0)
    expect(await nativeAccessToken(config, http, 1000)).toBe('at_1')
    const late = 3_600_000 - 30_000
    const [a, b] = await Promise.all([nativeAccessToken(config, http, late), nativeAccessToken(config, http, late)])
    expect([a, b]).toEqual(['at_2', 'at_2'])
    expect(posts.filter((p) => p.form.grant_type === 'refresh_token')).toHaveLength(1)
    expect(currentNativeSession()).toMatchObject({ refreshToken: 'rt_2', sub: 'user_a', name: 'Ernesto' })
  })

  it('signs out when Clerk refuses the refresh token', async () => {
    let first = true
    const { http } = fakeHttp(() => {
      if (first) {
        first = false
        return { status: 200, data: tokens(1) }
      }
      return { status: 400, data: { error: 'invalid_grant' } }
    })
    await signIn(http, 0)
    await expect(nativeAccessToken(config, http, 4_000_000)).rejects.toThrow()
    expect(currentNativeSession()).toBeUndefined()
  })

  it('keeps the sign-in when the refresh fails for another reason', async () => {
    let first = true
    const { http } = fakeHttp(() => {
      if (first) {
        first = false
        return { status: 200, data: tokens(1) }
      }
      return { status: 503, data: {} }
    })
    await signIn(http, 0)
    await expect(nativeAccessToken(config, http, 4_000_000)).rejects.toThrow('503')
    expect(currentNativeSession()).toBeDefined()
  })

  it('revokes the refresh token on sign-out', async () => {
    const { http, posts } = fakeHttp(() => ({ status: 200, data: tokens(1) }))
    await signIn(http, 0)
    await signOutNative(config, http)
    expect(posts.at(-1)).toEqual({ url: `${config.frontendApi}/oauth/token/revoke`, form: { client_id: 'client_android', token: 'rt_1' } })
    expect(await nativeAccessToken(config, http)).toBeNull()
  })
})
