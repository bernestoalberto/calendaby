import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GMAIL_CONSENT_VERSION } from '../src/domain/gmailConsent.js'
import { createApp } from './app.js'
import { openDb } from './db.js'
import { hasGmailConsent } from './gmailConsent.js'
import { openShared, type SharedStore } from './household.js'

const NOW = 1_000
const OLD_VERSION = GMAIL_CONSENT_VERSION - 1
const ROUTES = ['gmailConsent', 'grantGmailConsent', 'revokeGmailConsent']
const users: Record<string, string> = { tok_mom: 'user_mom', tok_dad: 'user_dad' }
const verify = (token: string) => Promise.resolve(users[token] ?? null)

let store: SharedStore
let app: ReturnType<typeof createApp>
const shared = () => Promise.resolve(store)

beforeEach(async () => {
  store = await openShared({ url: ':memory:', now: () => NOW })
  app = createApp(openDb(':memory:'), { verify, shared })
})

async function call(who: string | undefined, op: string, body: unknown = {}) {
  const res = await app.request(`/${op}`, {
    method: 'POST',
    headers: who ? { authorization: `Bearer ${who}` } : {},
    body: JSON.stringify(body),
  })
  return { status: res.status, body: (await res.json()) as unknown }
}

const grant = (who: string) => call(who, 'grantGmailConsent', { version: GMAIL_CONSENT_VERSION })

describe('Gmail consent', () => {
  it('is off until the person turns it on', async () => {
    expect(await call('tok_mom', 'gmailConsent')).toEqual({ status: 200, body: { enabled: false } })
    expect(await hasGmailConsent('user_mom', shared)).toBe(false)
  })

  it('turns on for that person only, records the version and time, and creates no household', async () => {
    expect(await grant('tok_mom')).toEqual({ status: 200, body: { enabled: true } })
    expect(await store.getGmailConsent('user_mom')).toEqual({ version: GMAIL_CONSENT_VERSION, agreedAt: NOW })
    expect((await call('tok_mom', 'gmailConsent')).body).toEqual({ enabled: true })
    expect(await hasGmailConsent('user_mom', shared)).toBe(true)
    expect((await call('tok_dad', 'gmailConsent')).body).toEqual({ enabled: false })
    expect(await hasGmailConsent('user_dad', shared)).toBe(false)
    expect(await store.householdOf('user_mom')).toBeUndefined()
  })

  it('turns off for that person only', async () => {
    await grant('tok_mom')
    await grant('tok_dad')
    expect(await call('tok_mom', 'revokeGmailConsent')).toEqual({ status: 200, body: { enabled: false } })
    expect(await hasGmailConsent('user_mom', shared)).toBe(false)
    expect(await hasGmailConsent('user_dad', shared)).toBe(true)
  })

  it('goes when Gmail is disconnected, so connecting again asks again', async () => {
    await grant('tok_mom')
    await grant('tok_dad')
    expect(await call('tok_mom', 'disconnectGoogle')).toEqual({ status: 200, body: { disconnected: true } })
    expect(await store.getGmailConsent('user_mom')).toBeUndefined()
    expect(await hasGmailConsent('user_dad', shared)).toBe(true)
  })

  it('does not report Gmail disconnected when the agreement could not be removed', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    vi.spyOn(store, 'removeGmailConsent').mockRejectedValue(new Error('down'))
    const deleteToken = vi.spyOn(store, 'deleteGoogleToken')
    const res = await app.request('/disconnectGoogle', { method: 'POST', headers: { authorization: 'Bearer tok_mom' }, body: '{}' })
    expect(res.status).toBe(500)
    expect(deleteToken).not.toHaveBeenCalled()
    logged.mockRestore()
  })

  it('counts an agreement to an older text as off, until the person agrees again', async () => {
    await store.setGmailConsent('user_mom', OLD_VERSION)
    expect((await call('tok_mom', 'gmailConsent')).body).toEqual({ enabled: false })
    expect(await hasGmailConsent('user_mom', shared)).toBe(false)
    await grant('tok_mom')
    expect(await hasGmailConsent('user_mom', shared)).toBe(true)
  })

  it.each([
    { version: OLD_VERSION },
    { version: GMAIL_CONSENT_VERSION + 1 },
    { version: String(GMAIL_CONSENT_VERSION) },
    { version: GMAIL_CONSENT_VERSION, userId: 'user_dad' },
    {},
  ])('refuses to record %j', async (body) => {
    expect((await call('tok_mom', 'grantGmailConsent', body)).status).toBe(400)
    expect(await store.getGmailConsent('user_mom')).toBeUndefined()
  })

  it('refuses input it does not know when reading or turning off', async () => {
    await grant('tok_mom')
    expect((await call('tok_mom', 'gmailConsent', { extra: 1 })).status).toBe(400)
    expect((await call('tok_mom', 'revokeGmailConsent', { extra: 1 })).status).toBe(400)
    expect(await hasGmailConsent('user_mom', shared)).toBe(true)
  })

  it.each(ROUTES)('%s needs a sign-in', async (op) => {
    const body = op === 'grantGmailConsent' ? { version: GMAIL_CONSENT_VERSION } : {}
    expect((await call(undefined, op, body)).status).toBe(401)
  })

  it('is off with no shared store or one that cannot be reached, and the routes answer 502', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const down = () => Promise.reject(new Error('down'))
    expect(await hasGmailConsent('user_mom', undefined)).toBe(false)
    expect(await hasGmailConsent('user_mom', down)).toBe(false)
    await grant('tok_mom')
    vi.spyOn(store, 'getGmailConsent').mockRejectedValue(new Error('down'))
    expect(await hasGmailConsent('user_mom', shared)).toBe(false)
    expect((await call('tok_mom', 'gmailConsent')).status).toBe(502)
    app = createApp(openDb(':memory:'), { verify, shared: down })
    expect((await grant('tok_mom')).status).toBe(502)
    expect((await call('tok_mom', 'revokeGmailConsent')).status).toBe(502)
    logged.mockRestore()
  })

  it('goes with the account when it is deleted, and leaves other people alone', async () => {
    await grant('tok_mom')
    await grant('tok_dad')
    expect((await call('tok_mom', 'deleteMyData')).status).toBe(200)
    expect(await store.getGmailConsent('user_mom')).toBeUndefined()
    expect(await hasGmailConsent('user_dad', shared)).toBe(true)
  })
})
