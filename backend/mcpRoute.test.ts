import { afterEach, describe, expect, it, vi } from 'vitest'
import { GET as metadata } from '../api/oauth-protected-resource'
import { GET, POST } from '../api/mcp'

const listTools = () =>
  new Request('http://localhost/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  })

afterEach(() => vi.unstubAllEnvs())

describe('/api/mcp', () => {
  it('asks an assistant without a token to sign in, and says where', async () => {
    vi.stubEnv('CLERK_SECRET_KEY', 'sk_test_x')
    vi.stubEnv('VOICE_DEV_USER_ID', '')
    vi.stubEnv('VERCEL', '')
    const response = await POST(listTools())
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toContain('http://localhost/.well-known/oauth-protected-resource/api/mcp')
  })

  it('serves the discovery page from the Clerk publishable key', async () => {
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', `pk_test_${Buffer.from('x.clerk.accounts.dev$').toString('base64')}`)
    const response = metadata(new Request('https://calendaby.vercel.app/.well-known/oauth-protected-resource/api/mcp'))
    expect(await response.json()).toMatchObject({ resource: 'https://calendaby.vercel.app/api/mcp', authorization_servers: ['https://x.clerk.accounts.dev'] })
    vi.stubEnv('VITE_CLERK_PUBLISHABLE_KEY', '')
    expect(metadata(new Request('https://calendaby.vercel.app/x')).status).toBe(503)
  })

  it('ignores the local test user on Vercel', async () => {
    vi.stubEnv('VERCEL', '1')
    vi.stubEnv('CLERK_SECRET_KEY', '')
    vi.stubEnv('VOICE_DEV_USER_ID', 'user_1')
    expect((await POST(listTools())).status).toBe(503)
  })

  it('has no event stream', () => {
    expect(GET().status).toBe(405)
  })
})
