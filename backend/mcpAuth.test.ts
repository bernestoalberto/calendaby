import { describe, expect, it } from 'vitest'
import { clerkIssuer, mcpChallenge, mcpResource, protectedResourceMetadata } from './mcpAuth.js'

const key = (host: string, kind = 'test') => `pk_${kind}_${Buffer.from(`${host}$`).toString('base64')}`

describe('MCP sign-in discovery', () => {
  it('reads the Clerk sign-in address from the publishable key', () => {
    expect(clerkIssuer(key('happy-otter-12.clerk.accounts.dev'))).toBe('https://happy-otter-12.clerk.accounts.dev')
    expect(clerkIssuer(key('clerk.calendaby.app', 'live'))).toBe('https://clerk.calendaby.app')
    expect(clerkIssuer('nonsense')).toBeUndefined()
    expect(clerkIssuer(undefined)).toBeUndefined()
  })

  it('names the endpoint and Clerk as its sign-in server', () => {
    expect(mcpResource('https://calendaby.vercel.app')).toBe('https://calendaby.vercel.app/api/mcp')
    expect(protectedResourceMetadata('https://calendaby.vercel.app', 'https://x.clerk.accounts.dev')).toEqual({
      resource: 'https://calendaby.vercel.app/api/mcp',
      authorization_servers: ['https://x.clerk.accounts.dev'],
      bearer_methods_supported: ['header'],
      scopes_supported: ['profile', 'email'],
      resource_name: 'Calendaby',
    })
  })

  it('answers a missing sign-in with a challenge that points to the discovery page', async () => {
    const response = mcpChallenge('https://calendaby.vercel.app')
    expect(response.status).toBe(401)
    expect(response.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="https://calendaby.vercel.app/.well-known/oauth-protected-resource/api/mcp"',
    )
  })
})
