import { describe, expect, it, vi } from 'vitest'
import { GMAIL_CONSENT_VERSION } from '../domain/gmailConsent'
import { gmailConsentApi } from './gmailConsentApi'

const answer = (body: unknown, status = 200) => vi.fn<typeof fetch>(() => Promise.resolve(Response.json(body, { status })))

describe('gmailConsentApi', () => {
  it.each([
    ['read', 'gmailConsent', {}],
    ['grant', 'grantGmailConsent', { version: GMAIL_CONSENT_VERSION }],
    ['revoke', 'revokeGmailConsent', {}],
  ] as const)('%s posts to %s', async (method, route, body) => {
    const fetchImpl = answer({ enabled: true })
    expect(await gmailConsentApi(fetchImpl)[method]()).toEqual({ enabled: true })
    expect(fetchImpl.mock.calls[0][0]).toBe(`/api/backend/${route}`)
    expect(fetchImpl.mock.calls[0][1]?.body).toBe(JSON.stringify(body))
  })

  it.each([
    [{ error: 'down' }, 502],
    [{ error: 'Not found' }, 404],
    [{}, 200],
    [{ enabled: 'yes' }, 200],
  ])('rejects %o with status %i instead of guessing', async (body, status) => {
    await expect(gmailConsentApi(answer(body, status)).read()).rejects.toThrow()
  })
})
