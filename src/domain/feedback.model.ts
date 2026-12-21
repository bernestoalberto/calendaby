import type { z } from 'zod'
import type { FeedbackInputSchema } from './feedback.js'

/** What the app sends: a title and a message. */
export type FeedbackInput = z.infer<typeof FeedbackInputSchema>

/** A message a parent sent from Profile > Help improve Calendaby, as the owner reads it. */
export interface FeedbackEntry {
  id: string
  userId: string
  title: string
  body: string
  /** Epoch ms. */
  createdAt: number
}

/** 'saved', or 'too_many' when the sender has used today's allowance. */
export type FeedbackResult = 'saved' | 'too_many'
