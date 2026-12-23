import type { FeedbackInput } from '../src/domain/feedback.model.js'

/** A saved message, with the account that sent it. */
export interface FeedbackMessage extends FeedbackInput {
  userId: string
}

/** Starts the owner's email and returns at once; it never throws. */
export type FeedbackNotifier = (message: FeedbackMessage) => void

/** Server settings; the email is skipped unless the key and the recipient are both set. */
export interface FeedbackEmailEnv {
  RESEND_API_KEY?: string
  FEEDBACK_EMAIL_TO?: string
  FEEDBACK_EMAIL_FROM?: string
}

export interface FeedbackAddresses {
  from: string
  to: string
}

export interface FeedbackEmail extends FeedbackAddresses {
  subject: string
  text: string
}

export interface FeedbackNotifierDeps {
  env: FeedbackEmailEnv
  fetch: typeof fetch
  /** Keeps the server alive until the work settles, after the reply has gone (Vercel's waitUntil). */
  defer: (work: Promise<void>) => void
}
