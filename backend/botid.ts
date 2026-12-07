import { checkBotId } from 'botid/server'
import type { BotIdGuardDeps } from './botid.model.js'

function parseExtraAllowedHosts(raw: string | undefined): string[] | undefined {
  if (!raw) return undefined
  const hosts = raw
    .split(',')
    .map((h) => h.trim())
    .filter(Boolean)
  return hosts.length > 0 ? hosts : undefined
}

function requestHeaders(request: Request): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [key, value] of request.headers.entries()) {
    headers[key] = value
  }
  return headers
}

/**
 * Verifies a request with Vercel BotID when running on Vercel.
 * Returns `true` outside Vercel (local dev, self-hosted Node, and Vitest) so those environments work without OIDC.
 */
export async function verifyHumanRequest(request: Request, deps: BotIdGuardDeps = {}): Promise<boolean> {
  const isVercel = deps.isVercel ?? Boolean(process.env.VERCEL)
  if (!isVercel) return true

  const extraAllowedHosts = deps.extraAllowedHosts ?? parseExtraAllowedHosts(process.env.BOTID_EXTRA_ALLOWED_HOSTS)
  const check = deps.check ?? checkBotId

  try {
    const verdict = await check({
      advancedOptions: {
        checkLevel: 'basic',
        headers: requestHeaders(request),
        ...(extraAllowedHosts ? { extraAllowedHosts } : {}),
      },
    })
    return !verdict.isBot || verdict.bypassed
  } catch (err) {
    console.error('BotID verification failed', err)
    return false
  }
}
