import { clerkIssuer } from '../backend/mcpAuth.js'

/** Served at /.well-known/oauth-authorization-server for older MCP clients that look for it here: Clerk's own metadata. */
export async function GET(): Promise<Response> {
  const issuer = clerkIssuer(process.env.VITE_CLERK_PUBLISHABLE_KEY)
  if (!issuer) return Response.json({ error: 'Sign-in is not configured' }, { status: 503 })
  const upstream = await fetch(`${issuer}/.well-known/oauth-authorization-server`)
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
  })
}
