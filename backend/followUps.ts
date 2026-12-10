import type { Hono } from 'hono'
import { z } from 'zod'
import type { FollowUpSuggester } from './followUps.model.js'
import type { Env } from './sharing.js'

const FOLLOW_UPS_PATH = '/suggestFollowUps'
const MAX_NOTE_LENGTH = 4000
const MAX_NOW_LENGTH = 64

const FollowUpsInput = z.strictObject({
  note: z.string().trim().min(1).max(MAX_NOTE_LENGTH),
  now: z.string().min(1).max(MAX_NOW_LENGTH),
})

/** Proposes follow-ups from a visit note. The note is family data: it is never logged, not even in an error. */
export function mountFollowUps(app: Hono<Env>, suggester: FollowUpSuggester | undefined): void {
  app.post(FOLLOW_UPS_PATH, async (c) => {
    const userId = c.get('userId')
    if (!userId) return c.json({ error: 'Sign in required' }, 401)
    const input = FollowUpsInput.safeParse(await c.req.json().catch(() => null))
    // A zod message can quote the input, so the reply names no detail.
    if (!input.success) return c.json({ error: 'Bad request' }, 400)
    if (!suggester) return c.json({ error: 'Suggestions are not configured' }, 503)
    try {
      return c.json({ suggestions: await suggester(input.data.note, input.data.now) })
    } catch (err) {
      console.error('follow-up suggestions failed', err instanceof Error ? err.name : typeof err)
      return c.json({ error: 'Could not suggest follow-ups' }, 502)
    }
  })
}
