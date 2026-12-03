import type { ModelAdapter, ModelRequest, ModelResponse } from '../runtime.model.ts'

export type StubHandler = (request: ModelRequest) => ModelResponse | Promise<ModelResponse>

/** Deterministic ModelAdapter for offline tests (zero network or live LLM calls). */
export function createStubAdapter(handler: StubHandler): ModelAdapter {
  return {
    complete: (request) => Promise.resolve(handler(request)),
  }
}
