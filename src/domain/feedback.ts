import { z } from 'zod'

export const FEEDBACK_TITLE_MAX = 80
export const FEEDBACK_BODY_MAX = 2000
/** Messages one person can send in a day; keeps the owner's inbox usable if an account is abused. */
export const FEEDBACK_DAILY_LIMIT = 5

/** What the app sends and the server accepts: both parts required, trimmed, with a length limit. */
export const FeedbackInputSchema = z.strictObject({
  title: z.string().trim().min(1).max(FEEDBACK_TITLE_MAX),
  body: z.string().trim().min(1).max(FEEDBACK_BODY_MAX),
})
