import { GMAIL_CONSENT_VERSION, GmailConsentStatusSchema } from '../domain/gmailConsent'
import type { GmailConsentApi, GmailConsentStatus } from '../domain/gmailConsent.model'
import { callBackend } from './remote'

/** The signed-in person's agreement to the wider Gmail search, kept on the server. */
export function gmailConsentApi(fetchImpl: typeof fetch = fetch): GmailConsentApi {
  const call = async (route: string, body: unknown): Promise<GmailConsentStatus> =>
    GmailConsentStatusSchema.parse(await callBackend<unknown>(route, body, fetchImpl))
  return {
    read: () => call('gmailConsent', {}),
    grant: () => call('grantGmailConsent', { version: GMAIL_CONSENT_VERSION }),
    revoke: () => call('revokeGmailConsent', {}),
  }
}
