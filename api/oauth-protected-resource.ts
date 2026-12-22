import { clerkIssuer, protectedResourceMetadata } from '../backend/mcpAuth.js'

/** Served at /.well-known/oauth-protected-resource (vercel.json), so Gemini can find where parents sign in. */
export function GET(request: Request): Response {
  const issuer = clerkIssuer(process.env.VITE_CLERK_PUBLISHABLE_KEY)
  if (!issuer) return Response.json({ error: 'Sign-in is not configured' }, { status: 503 })
  return Response.json(protectedResourceMetadata(new URL(request.url).origin, issuer), { headers: { 'access-control-allow-origin': '*' } })
}
