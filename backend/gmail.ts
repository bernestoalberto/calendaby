import { createClerkClient } from '@clerk/backend'
import {
  googleOAuthConfigFromEnv,
  refreshGoogleAccessToken,
} from './googleOAuth.js'
import {
  GoogleError,
  InvalidGoogleGrantError,
  type GoogleTokenOptions,
} from './googleOAuth.model.js'
import { sharedStore } from './sharedStore.js'

export { GoogleError }

export function googleStatusError(service: string, status: number): Error {
  if (status === 401) return new GoogleError('Google access expired. Sign out of Calendaby and sign in again.')
  if (status === 403) {
    return new GoogleError(
      `Google refused ${service} access. Sign in again and allow ${service}; also check that the ${service} API is enabled for the project and your account is a test user.`,
    )
  }
  return new Error(`${service} returned ${status}`)
}

export interface Mail {
  id: string
  from: string
  subject: string
  date: string
  body: string
}

interface Mailbox {
  search(query: string, max: number): Promise<Mail[]>
}

const API = 'https://gmail.googleapis.com/gmail/v1/users/me/messages'
const MAX_BODY = 4000

interface Part {
  mimeType?: string
  body?: { data?: string }
  parts?: Part[]
}

interface Message {
  payload?: Part & { headers?: { name: string; value: string }[] }
}

function decode(data: string | undefined): string {
  return data ? Buffer.from(data, 'base64url').toString('utf8') : ''
}

function textOf(part: Part, mime: string): string {
  if (part.mimeType === mime) return decode(part.body?.data)
  for (const child of part.parts ?? []) {
    const found = textOf(child, mime)
    if (found) return found
  }
  return ''
}

/** Removes every <tag>...</tag> block by position, so a long page cannot make a regex backtrack. */
function dropBlocks(html: string, tag: string): string {
  const lower = html.toLowerCase()
  const open = `<${tag}`
  const close = `</${tag}>`
  let out = ''
  let from = 0
  for (let start = lower.indexOf(open); start !== -1; start = lower.indexOf(open, from)) {
    out += html.slice(from, start) + ' '
    const end = lower.indexOf(close, start)
    from = end === -1 ? html.length : end + close.length
  }
  return out + html.slice(from)
}

function stripTags(html: string): string {
  let out = ''
  let from = 0
  for (let start = html.indexOf('<'); start !== -1; start = html.indexOf('<', from)) {
    out += html.slice(from, start) + ' '
    const end = html.indexOf('>', start + 1)
    from = end === -1 ? html.length : end + 1
  }
  return out + html.slice(from)
}

function bodyText(payload: Part): string {
  const plain = textOf(payload, 'text/plain')
  const text = plain || stripTags(dropBlocks(dropBlocks(textOf(payload, 'text/html'), 'style'), 'script'))
  return text.replace(/\s+/g, ' ').trim().slice(0, MAX_BODY)
}

export function gmailMailbox(accessToken: string, fetchImpl: typeof fetch = fetch): Mailbox {
  const get = async <T>(url: string): Promise<T> => {
    const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${accessToken}` } })
    if (!res.ok) throw googleStatusError('Gmail', res.status)
    return (await res.json()) as T
  }
  return {
    async search(query, max) {
      const list = await get<{ messages?: { id: string }[] }>(
        `${API}?${new URLSearchParams({ q: query, maxResults: String(max) })}`,
      )
      return Promise.all(
        (list.messages ?? []).map(async ({ id }): Promise<Mail> => {
          const msg = await get<Message>(`${API}/${id}?format=full`)
          const header = (name: string) => msg.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? ''
          return {
            id,
            from: header('from'),
            subject: header('subject'),
            date: header('date'),
            body: msg.payload ? bodyText(msg.payload) : '',
          }
        }),
      )
    },
  }
}

const DEVICE_USER_PREFIX = 'dev_'

async function storedGoogleAccessToken(userId: string, options: GoogleTokenOptions): Promise<string | undefined> {
  const config = options.oauthConfig ?? googleOAuthConfigFromEnv()
  const provider = options.shared ?? (config ? sharedStore : undefined)
  if (!config || !provider) return undefined
  try {
    const store = await provider()
    const saved = await store.getGoogleToken(userId)
    if (!saved) return undefined
    try {
      return await refreshGoogleAccessToken(config, saved.refreshToken, options.fetchImpl)
    } catch (err) {
      if (err instanceof InvalidGoogleGrantError) await store.deleteGoogleToken(userId)
      throw err
    }
  } catch (err) {
    if (err instanceof GoogleError) throw err
    // If sharedStore is not configured locally, fall through to Clerk for web users.
    return undefined
  }
}

/** The Google token for this user (native PKCE refresh token first, then Clerk); it never leaves the server. */
export async function googleAccessToken(userId: string, options: GoogleTokenOptions = {}): Promise<string> {
  const stored = await storedGoogleAccessToken(userId, options)
  if (stored) return stored
  const secretKey = process.env.CLERK_SECRET_KEY
  if (!secretKey || userId.startsWith(DEVICE_USER_PREFIX)) {
    throw new GoogleError('Google is not connected to this account. Connect Gmail to allow access.')
  }
  const { data } = await createClerkClient({ secretKey }).users.getUserOauthAccessToken(userId, 'google')
  const token = data[0]?.token
  if (!token) {
    throw new GoogleError('Google is not connected to this account. Connect Gmail to allow access.')
  }
  return token
}

export async function googleConnectionStatus(
  userId: string,
  options: GoogleTokenOptions = {},
): Promise<{ connected: boolean; email?: string; scopes: string[] }> {
  const provider = options.shared ?? sharedStore
  try {
    const store = await provider()
    const saved = await store.getGoogleToken(userId)
    if (saved) {
      return {
        connected: true,
        ...(saved.email ? { email: saved.email } : {}),
        scopes: saved.scopes.split(/\s+/).filter(Boolean),
      }
    }
  } catch {
    // Shared store unavailable; fall through to Clerk check.
  }
  const secretKey = process.env.CLERK_SECRET_KEY
  if (!secretKey || userId.startsWith(DEVICE_USER_PREFIX)) {
    return { connected: false, scopes: [] }
  }
  try {
    const { data } = await createClerkClient({ secretKey }).users.getUserOauthAccessToken(userId, 'google')
    const first = data[0]
    if (!first?.token) return { connected: false, scopes: [] }
    return { connected: true, scopes: first.scopes ?? [] }
  } catch {
    return { connected: false, scopes: [] }
  }
}
