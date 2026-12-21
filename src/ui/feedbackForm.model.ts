import type { FeedbackInput } from '../domain/feedback.model'

/** Hands a message to the server; rejects with the reason to show the parent. */
export type FeedbackSend = (input: FeedbackInput) => Promise<unknown>
