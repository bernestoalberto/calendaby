import { beforeEach, describe, expect, it, vi } from 'vitest'

const storage = new Map<string, string>()
vi.stubGlobal('sessionStorage', {
  getItem: (k: string) => storage.get(k) ?? null,
  setItem: (k: string, v: string) => storage.set(k, v),
  removeItem: (k: string) => storage.delete(k),
  clear: () => storage.clear(),
})

const mockBackend = vi.hoisted(() => vi.fn())
const mockBrowserClose = vi.hoisted(() => vi.fn(async () => undefined))

vi.mock('./agents/remote', () => ({
  callBackend: mockBackend,
}))

vi.mock('@capacitor/browser', () => ({
  Browser: {
    open: vi.fn(async () => undefined),
    close: mockBrowserClose,
  },
}))

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async () => ({ remove: async () => undefined })),
  },
}))

import {
  handleNativeGoogleCallback,
  GOOGLE_REDIRECT_URI,
  NATIVE_OAUTH_REDIRECT_URI,
  rememberGoogleReturn,
  takeGoogleReturn,
  startNativeGoogleOAuth,
} from './googleConnect'

describe('native Google OAuth PKCE flow', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mockBackend.mockReset()
    mockBrowserClose.mockClear()
  })

  it('starts PKCE flow in system browser and exchanges returned code', async () => {
    mockBackend
      .mockResolvedValueOnce({
        enabled: true,
        clientId: 'client-123',
        scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
      })
      .mockResolvedValueOnce({
        connected: true,
        email: 'parent@example.com',
        scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
      })

    let openedUrl = ''
    await startNativeGoogleOAuth(async (url) => {
      openedUrl = url
    })

    const authUrl = new URL(openedUrl)
    expect(authUrl.origin).toBe('https://accounts.google.com')
    expect(authUrl.searchParams.get('client_id')).toBe('client-123')
    expect(authUrl.searchParams.get('redirect_uri')).toBe(GOOGLE_REDIRECT_URI)
    expect(authUrl.searchParams.get('code_challenge_method')).toBe('S256')
    expect(authUrl.searchParams.get('access_type')).toBe('offline')
    expect(authUrl.searchParams.get('prompt')).toBe('consent')
    const state = authUrl.searchParams.get('state')
    expect(state).toBeTruthy()

    const result = await handleNativeGoogleCallback(`${NATIVE_OAUTH_REDIRECT_URI}?code=google-code-1&state=${state}`)
    expect(mockBrowserClose).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      connected: true,
      email: 'parent@example.com',
      scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    })
    expect(mockBackend).toHaveBeenLastCalledWith('exchangeGoogleCode', {
      code: 'google-code-1',
      codeVerifier: expect.any(String),
      redirectUri: GOOGLE_REDIRECT_URI,
    })
  })

  it('rejects state mismatch and access_denied', async () => {
    mockBackend.mockResolvedValueOnce({
      enabled: true,
      clientId: 'client-123',
      scopes: ['https://www.googleapis.com/auth/gmail.readonly'],
    })
    await startNativeGoogleOAuth(async () => undefined)
    await expect(handleNativeGoogleCallback(`${NATIVE_OAUTH_REDIRECT_URI}?code=c&state=wrong`)).rejects.toThrow(
      'could not be verified',
    )

    await expect(handleNativeGoogleCallback(`${NATIVE_OAUTH_REDIRECT_URI}?error=access_denied`)).rejects.toThrow(
      'cancelled',
    )
  })
})

describe('Google connect return place', () => {
  it('returns once to where Connect Gmail was tapped', () => {
    rememberGoogleReturn('account')
    expect(takeGoogleReturn()).toBe('account')
    expect(takeGoogleReturn()).toBeUndefined()
  })

  it('ignores an unknown stored place', () => {
    sessionStorage.setItem('calendaby.googleReturn', 'elsewhere')
    expect(takeGoogleReturn()).toBeUndefined()
  })
})
