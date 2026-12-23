import type {
  FeedbackAddresses,
  FeedbackEmail,
  FeedbackMessage,
  FeedbackNotifier,
  FeedbackNotifierDeps,
} from './feedbackEmail.model.js'

const RESEND_URL = 'https://api.resend.com/emails'
const USER_AGENT = 'calendaby'
const DEFAULT_FROM = 'Calendaby <onboarding@resend.dev>'
const SUBJECT_PREFIX = '[Calendaby feedback] '
const SEND_TIMEOUT_MS = 5000
const NOT_CONFIGURED_LOG = 'feedback email not configured'
const FAILED_LOG = 'feedback email failed'
// Control and invisible formatting characters could forge header lines or reorder the text the owner reads.
// ZWNJ and ZWJ (U+200C, U+200D) stay: family emoji and Persian or Indic words need them.
const UNSAFE_CHARS = /(?!\u200C|\u200D)[\p{Cc}\p{Cf}\u2028\u2029]/gu
const UNSAFE_CHARS_EXCEPT_LAYOUT = /(?!\u200C|\u200D|[\n\t])[\p{Cc}\p{Cf}\u2028\u2029]/gu
const WHITESPACE_RUN = /\s+/g

const oneLine = (text: string) => text.replace(UNSAFE_CHARS, ' ').replace(WHITESPACE_RUN, ' ').trim()
const plainText = (text: string) => text.replace(UNSAFE_CHARS_EXCEPT_LAYOUT, ' ')
const errorName = (err: unknown) => (err instanceof Error ? err.name : 'unknown error')

/** Plain text only: the title and message are typed by a parent and may hold HTML. */
export function buildEmail({ userId, title, body }: FeedbackMessage, { from, to }: FeedbackAddresses): FeedbackEmail {
  const subjectTitle = oneLine(title)
  return {
    from,
    to,
    subject: `${SUBJECT_PREFIX}${subjectTitle}`,
    text: plainText(`Title: ${title}\n\n${body}\n\nAccount: ${userId}`),
  }
}

/** Never rejects, and logs only a status or an error name: the message is private and errors can quote it. */
async function sendEmail({ env, fetch: send }: FeedbackNotifierDeps, message: FeedbackMessage): Promise<void> {
  try {
    const { RESEND_API_KEY: key, FEEDBACK_EMAIL_TO: to, FEEDBACK_EMAIL_FROM: from } = env
    if (!key || !to) {
      console.warn(NOT_CONFIGURED_LOG)
      return
    }
    const response = await send(RESEND_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
      body: JSON.stringify(buildEmail(message, { from: from || DEFAULT_FROM, to })),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!response.ok) console.error(FAILED_LOG, response.status)
  } catch (err) {
    console.error(FAILED_LOG, errorName(err))
  }
}

/** Emails the owner about a saved message in the background. */
export function createFeedbackNotifier(deps: FeedbackNotifierDeps): FeedbackNotifier {
  return (message) => {
    try {
      deps.defer(sendEmail(deps, message))
    } catch (err) {
      console.error(FAILED_LOG, errorName(err))
    }
  }
}
