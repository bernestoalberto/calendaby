import { z } from 'zod'
import type { ModelAdapter, ModelRequest, ModelResponse, OpenAiCompatConfig } from '../runtime.model.ts'

const ChatCompletionResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable().optional(),
        }),
      }),
    )
    .min(1),
  usage: z
    .object({
      prompt_tokens: z.number().optional(),
      completion_tokens: z.number().optional(),
    })
    .optional(),
})

function trimTrailingSlashes(url: string): string {
  let end = url.length
  while (end > 0 && url[end - 1] === '/') end--
  return url.slice(0, end)
}

/** Adapter for any OpenAI-compatible /v1/chat/completions endpoint (OpenAI, OpenRouter, Ollama, vLLM, Groq). */
export function createOpenAiCompatAdapter(config: OpenAiCompatConfig): ModelAdapter {
  const fetchImpl = config.fetchFn ?? fetch
  const endpoint = `${trimTrailingSlashes(config.baseUrl)}/chat/completions`

  return {
    async complete(request: ModelRequest): Promise<ModelResponse> {
      const headers: Record<string, string> = { 'content-type': 'application/json' }
      if (config.apiKey) headers.authorization = `Bearer ${config.apiKey}`

      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        signal: request.signal,
        body: JSON.stringify({
          model: config.models[request.tier],
          messages: request.messages.map((m) => ({ role: m.role, content: m.content })),
        }),
      })

      if (!response.ok) {
        throw new Error(`Model request failed with HTTP ${response.status}`)
      }
      const parsed = ChatCompletionResponseSchema.parse(await response.json())
      return {
        text: parsed.choices[0].message.content ?? '',
        usage: parsed.usage
          ? { inputTokens: parsed.usage.prompt_tokens, outputTokens: parsed.usage.completion_tokens }
          : undefined,
      }
    },
  }
}
