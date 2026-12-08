import { afterEach, describe, expect, it } from 'vitest'
import { createApp } from './app'
import { authenticate, authorize } from './auth'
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
