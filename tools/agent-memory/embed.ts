import { z } from 'zod'
import type { Embed } from './memory.model.ts'

const URL_EMBED = 'http://127.0.0.1:11434/api/embed'
// embeddinggemma's template adds nothing, so the tool does. The exact wording is unverified (see the plan).
const PREFIXES = { query: 'task: search result | query: ', document: 'title: none | text: ' }
// Longer than the database timeouts: the first call may have to load the model.
const TIMEOUT_MS = 10_000

const Reply = z.object({ embeddings: z.tuple([z.array(z.number()).length(768)]) })

export function createEmbed(send: typeof fetch = fetch): Embed {
  return async (text, purpose) => {
    const response = await send(URL_EMBED, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'embeddinggemma', input: `${PREFIXES[purpose]}${text}`, truncate: false }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`embedder status ${response.status}`)
    return Reply.parse(await response.json()).embeddings[0]
  }
}
