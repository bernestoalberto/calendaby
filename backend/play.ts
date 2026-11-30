import { createSign } from 'node:crypto'
import { z } from 'zod'
import { PlaySubscription, type PlayClient, type PlayConfig } from './playTypes.js'

const ServiceAccount = z.looseObject({
  client_email: z.string().min(1),
  private_key: z.string().min(1),
  token_uri: z.string().url().default('https://oauth2.googleapis.com/token'),
})

const API = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications'
const SCOPE = 'https://www.googleapis.com/auth/androidpublisher'
const b64url = (s: string | Buffer) => Buffer.from(s).toString('base64url')

/** Reads PLAY_* from the environment. Undefined when any is missing, which also means nothing is gated. */
export function playConfigFromEnv(env: NodeJS.ProcessEnv = process.env): PlayConfig | undefined {
  const { PLAY_SERVICE_ACCOUNT_JSON: serviceAccountJson, PLAY_PACKAGE_NAME: packageName, PLAY_PRODUCT_ID: productId } = env
  return serviceAccountJson && packageName && productId ? { serviceAccountJson, packageName, productId } : undefined
}

export function googlePlayClient(config: PlayConfig): PlayClient {
  const account = ServiceAccount.parse(JSON.parse(config.serviceAccountJson))
  const http = config.fetch ?? fetch
  const now = config.now ?? Date.now
  let cached: { token: string; until: number } | undefined

  async function accessToken(): Promise<string> {
    if (cached && cached.until > now() + 60_000) return cached.token
    const iat = Math.floor(now() / 1000)
    const claims = { iss: account.client_email, scope: SCOPE, aud: account.token_uri, iat, exp: iat + 3600 }
    const unsigned = `${b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64url(JSON.stringify(claims))}`
    const signature = createSign('RSA-SHA256').update(unsigned).sign(account.private_key)
    const res = await http(account.token_uri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${unsigned}.${b64url(signature)}` }),
    })
    if (!res.ok) throw new Error(`Google sign-in for the service account failed (${res.status})`)
    const body = z.object({ access_token: z.string().min(1), expires_in: z.number().positive() }).parse(await res.json())
    cached = { token: body.access_token, until: now() + body.expires_in * 1000 }
    return cached.token
  }

  async function call(url: string, init: RequestInit): Promise<Response> {
    const res = await http(url, { ...init, headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' } })
    if (!res.ok) throw new Error(`Google Play answered ${res.status}`)
    return res
  }

  const pkg = encodeURIComponent(config.packageName)
  return {
    productId: config.productId,
    async getSubscription(purchaseToken) {
      const res = await call(`${API}/${pkg}/purchases/subscriptionsv2/tokens/${encodeURIComponent(purchaseToken)}`, { method: 'GET' })
      return PlaySubscription.parse(await res.json())
    },
    async acknowledge(productId, purchaseToken) {
      await call(`${API}/${pkg}/purchases/subscriptions/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:acknowledge`, {
        method: 'POST',
        body: '{}',
      })
    },
  }
}
