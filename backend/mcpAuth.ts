const MCP_PATH = '/api/mcp'
const METADATA_PATH = '/.well-known/oauth-protected-resource'
const PUBLISHABLE_KEY = /^pk_(test|live)_([A-Za-z0-9+/=_-]+)$/
const SCOPES = ['profile', 'email']

/** Clerk's sign-in server (its Frontend API), which the publishable key encodes as base64 of "<host>$". */
export function clerkIssuer(publishableKey: string | undefined): string | undefined {
  const encoded = PUBLISHABLE_KEY.exec(publishableKey ?? '')?.[2]
  const host = encoded ? Buffer.from(encoded, 'base64').toString('utf8') : ''
  return host.endsWith('$') && host.length > 1 ? `https://${host.slice(0, -1)}` : undefined
}

/** The MCP endpoint's own address, which Clerk puts in each token's audience. */
export function mcpResource(origin: string): string {
  return `${origin}${MCP_PATH}`
}

/** OAuth protected resource metadata (RFC 9728): tells Gemini to sign the parent in with Clerk. */
export function protectedResourceMetadata(origin: string, issuer: string) {
  return {
    resource: mcpResource(origin),
    authorization_servers: [issuer],
    bearer_methods_supported: ['header'],
    scopes_supported: SCOPES,
    resource_name: 'Calendaby',
  }
}

/** The 401 an MCP client reads to find where to sign in. */
export function mcpChallenge(origin: string): Response {
  return Response.json(
    { error: 'Sign in required' },
    { status: 401, headers: { 'www-authenticate': `Bearer resource_metadata="${origin}${METADATA_PATH}${MCP_PATH}"` } },
  )
}
