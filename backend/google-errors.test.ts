import { describe, expect, it } from 'vitest'
import { listCalendarEvents } from './calendar.js'
import { errorSummary } from './errorSummary.js'
import { GoogleError, gmailMailbox } from './gmail.js'
import { exchangeGoogleAuthCode, refreshGoogleAccessToken } from './googleOAuth.js'

const status = (code: number) => (async () => new Response('{}', { status: code })) as typeof fetch

describe('Google failures the parent can fix', () => {
  it('reports a refused Gmail call as a GoogleError', async () => {
    await expect(gmailMailbox('t', status(403)).search('x', 1)).rejects.toThrow(GoogleError)
  })

  it('says to sign in again when the token expired', async () => {
    await expect(listCalendarEvents('t', 0, 1, status(401))).rejects.toThrow(/sign in again/i)
  })

  it('keeps other statuses generic', async () => {
    const err = await listCalendarEvents('t', 0, 1, status(500)).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(Error)
    expect(err).not.toBeInstanceOf(GoogleError)
  })
})

describe('Google failures in the log', () => {
  const config = { clientId: 'client' }
  const code = { code: 'c', codeVerifier: 'v', redirectUri: 'https://example.com' }
  const refused = (body: object, code: number) => () => Promise.resolve(Response.json(body, { status: code }))
  const summaryOf = (work: Promise<unknown>) => work.then(() => 'no error', errorSummary)

  it.each([
    [401, 'GoogleError 401'],
    [403, 'GoogleError 403'],
    [500, 'GoogleStatusError 500'],
  ])('a %i from Gmail or Calendar is named with its status', async (code, summary) => {
    expect(await summaryOf(gmailMailbox('t', status(code)).search('x', 1))).toBe(summary)
    expect(await summaryOf(listCalendarEvents('t', 0, 1, status(code)))).toBe(summary)
  })

  it('names a failed connection or token refresh with its status', async () => {
    expect(await summaryOf(exchangeGoogleAuthCode(config, code, status(400)))).toBe('GoogleError 400')
    expect(await summaryOf(refreshGoogleAccessToken(config, 'r', refused({ error: 'invalid_grant' }, 400)))).toBe('InvalidGoogleGrantError 400')
    expect(await summaryOf(refreshGoogleAccessToken(config, 'r', status(503)))).toBe('GoogleStatusError 503')
  })
})
