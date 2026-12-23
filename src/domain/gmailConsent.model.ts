import type { z } from 'zod'
import type { GmailConsentStatusSchema } from './gmailConsent.js'

/** A person's stored agreement to the wider Gmail search. */
export interface GmailConsent {
  /** The version of the consent text they agreed to. */
  version: number
  /** Epoch ms. */
  agreedAt: number
}

/** What the consent routes answer. */
export type GmailConsentStatus = z.infer<typeof GmailConsentStatusSchema>

/** The consent routes as the app calls them; each rejects when the server gave no valid answer. */
export interface GmailConsentApi {
  read: () => Promise<GmailConsentStatus>
  grant: () => Promise<GmailConsentStatus>
  revoke: () => Promise<GmailConsentStatus>
}
