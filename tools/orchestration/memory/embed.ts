import { z } from 'zod'
import type { EmbedFn } from './postgres-store.ts'

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434'
const DEFAULT_EMBED_MODEL = 'embeddinggemma'
const EMBED_TIMEOUT_MS = 8000

const EmbedResponseSchema = z.object({
  embeddings: z.array(z.array(z.number()).min(1)).min(1),
})

export type OllamaEmbedConfig = {
  baseUrl?: string
  model?: string
  fetchFn?: typeof fetch
}

function trimTrailingSlashes(url: string): string {
  let end = url.length
  while (end > 0 && url[end - 1] === '/') end--
  return url.slice(0, end)
}

/** Creates an Ollama embedding function compatible with PostgresMemoryStore. */
export function createOllamaEmbed(config?: OllamaEmbedConfig): EmbedFn {
  const baseUrl = trimTrailingSlashes(config?.baseUrl ?? process.env.OLLAMA_URL ?? DEFAULT_OLLAMA_URL)
  const model = config?.model ?? process.env.EMBED_MODEL ?? DEFAULT_EMBED_MODEL
  const fetchImpl = config?.fetchFn ?? fetch

  return async (text, purpose) => {
    const prefix = purpose === 'query' ? 'task: search result | query: ' : 'title: none | text: '
    const response = await fetchImpl(`${baseUrl}/api/embed`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(EMBED_TIMEOUT_MS),
      body: JSON.stringify({ model, input: `${prefix}${text}` }),
    })
    if (!response.ok) throw new Error(`Ollama embed HTTP ${response.status}`)
    const parsed = EmbedResponseSchema.parse(await response.json())
    return parsed.embeddings[0]
  }
}
