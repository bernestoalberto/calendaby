import { afterEach, describe, expect, it, vi } from 'vitest'
import { POST } from '../api/home'

const post = (body: string, authorization?: string) =>
  new Request('http://localhost/api/home', { method: 'POST', headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) }, body })

afterEach(() => vi.unstubAllEnvs())

describe('/api/home', () => {
  it('accepts nothing when sign-in is not configured', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('CLERK_SECRET_KEY', '')
    vi.stubEnv('VOICE_DEV_USER_ID', 'user_1')
    expect((await POST(post('{}', 'Bearer x'))).status).toBe(503)
  })

  it('refuses a body that is not a Google Home request', async () => {
    vi.stubEnv('VERCEL', '')
    vi.stubEnv('VOICE_DEV_USER_ID', 'user_1')
    expect((await POST(post('{"hello":1}'))).status).toBe(400)
  })
})
