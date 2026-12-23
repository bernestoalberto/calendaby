import type { Hono } from 'hono'
import { z } from 'zod'
import { GMAIL_CONSENT_VERSION, GmailConsentInputSchema } from '../src/domain/gmailConsent.js'
import type { GmailConsentStatus } from '../src/domain/gmailConsent.model.js'
import { errorSummary } from './errorSummary.js'
import type { SharedStore } from './household.js'
import { failure, type Env, type SharedProvider } from './sharing.js'

const NoInput = z.strictObject({})
const ON: GmailConsentStatus = { enabled: true }
const OFF: GmailConsentStatus = { enabled: false }

async function agreedToCurrent(store: SharedStore, userId: string): Promise<boolean> {
  const consent = await store.getGmailConsent(userId)
  return consent?.version === GMAIL_CONSENT_VERSION
}

/** Whether this person's import may use the wider search. Anything but a stored agreement to today's text means no. */
export async function hasGmailConsent(userId: string, shared: SharedProvider | undefined): Promise<boolean> {
  if (!shared) return false
  try {
    return await agreedToCurrent(await shared(), userId)
  } catch (err) {
    console.error('gmail consent unavailable', errorSummary(err))
    return false
  }
}

/** Registers the consent routes. They need a sign-in but no household, so using them never creates one. */
export function mountGmailConsent(app: Hono<Env>, shared: SharedProvider) {
  function route<S extends z.ZodType>(
    id: string,
    input: S,
    run: (store: SharedStore, userId: string, body: z.infer<S>) => Promise<GmailConsentStatus>,
  ) {
    app.post(`/${id}`, async (c) => {
      const userId = c.get('userId')
      if (!userId) return c.json({ error: 'Sign in required' }, 401)
      const body = input.safeParse(await c.req.json().catch(() => null))
      if (!body.success) return c.json({ error: body.error.message }, 400)
      try {
        return c.json(await run(await shared(), userId, body.data))
      } catch (err) {
        return failure(c, err)
      }
    })
  }

  route('gmailConsent', NoInput, async (store, userId) => ((await agreedToCurrent(store, userId)) ? ON : OFF))

  route('grantGmailConsent', GmailConsentInputSchema, async (store, userId, { version }) => {
    await store.setGmailConsent(userId, version)
    return ON
  })

  route('revokeGmailConsent', NoInput, async (store, userId) => {
    await store.removeGmailConsent(userId)
    return OFF
  })
}
