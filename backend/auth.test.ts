import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { authenticate, authenticateLinked, authorize } from './auth'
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

  it('accepts a 256-bit dev_ device token without Clerk and hashes it to a stable userId', async () => {
    const devToken = `dev_${'a'.repeat(64)}`
    const first = await authenticate(req(`Bearer ${devToken}`), verify)
    const second = await authenticate(req(`Bearer ${devToken}`))
    expect(first).toEqual(second)
    expect(first).not.toBeInstanceOf(Response)
    if (!(first instanceof Response)) {
      expect(first.userId).toMatch(/^dev_[0-9a-f]{64}$/)
      expect(first.userId).not.toBe(devToken)
    }
    expect((await authorize(req('Bearer dev_short'), verify))?.status).toBe(401)
  })
})

describe('authenticate on Vercel', () => {
  const devToken = `dev_${'b'.repeat(64)}`

  it('returns 503 without CLERK_SECRET_KEY or an injected verifier', async () => {
    const result = await authenticate(req('Bearer good'), undefined, { isVercel: true })
    expect(result).toBeInstanceOf(Response)
    expect((result as Response).status).toBe(503)
  })

  it('returns 503 before accepting a dev_ device token', async () => {
    const result = await authenticate(req(`Bearer ${devToken}`), undefined, { isVercel: true })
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
    expect((await authenticateLinked(req(`Bearer dev_${'a'.repeat(64)}`), verify)) instanceof Response).toBe(true)
  })
})
