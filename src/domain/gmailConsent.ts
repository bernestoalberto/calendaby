import { z } from 'zod'

/** The consent text people agree to today. Raise it when that text changes: everyone who agreed before is asked again. */
export const GMAIL_CONSENT_VERSION = 1

/** What the app sends when someone turns the wider search on: the version of the text it showed, which must be today's. */
export const GmailConsentInputSchema = z.strictObject({ version: z.literal(GMAIL_CONSENT_VERSION) })

/** What the consent routes answer. */
export const GmailConsentStatusSchema = z.object({ enabled: z.boolean() })

/** The text approved by the owner in docs/PLAN_GMAIL_HEALTH.md. Changing it means raising the version above. */
export const GMAIL_CONSENT_TITLE = 'Find more health appointments?'
export const GMAIL_CONSENT_PARAGRAPHS: readonly string[] = [
  'Calendaby can also search your Gmail for therapy, pharmacy, dental and other health appointments, for your baby and for you or another caregiver.',
  "Calendaby searches when you connect Gmail, when you tap Sync Gmail, and automatically when you open or return to the app (about every 30 minutes at most while it stays open). Our server sends the sender, subject, date and text of matching emails to OpenRouter and its AI model provider to find appointments. Some matches will not be appointments. They can contain health information, yours or someone else's, and can be sent again on later checks.",
  'We keep the appointment details, not the email. We only allow AI providers that do not collect your data. You can turn this off at any time. Turning it off stops new wider searches. Items already found are kept until you delete your data.',
]
