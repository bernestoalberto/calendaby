import { z } from 'zod'
import type { DomainPack, ModelTier, PolicyGate } from '../core/pack.model.ts'
import type { MemoryStore } from '../memory/memory.model.ts'

export type ModelRole = 'system' | 'user' | 'assistant' | 'tool'

export type ModelMessage = {
  role: ModelRole
  content: string
}

export type ToolSpec = {
  name: string
  description: string
  parameters: Record<string, unknown>
}

export type ToolCall = {
  name: string
  arguments: Record<string, unknown>
}

export type TokenUsage = {
  inputTokens?: number
  outputTokens?: number
}

export type ModelRequest = {
  agentId: string
  tier: ModelTier
  messages: readonly ModelMessage[]
  tools?: readonly ToolSpec[]
  signal: AbortSignal
}

export type ModelResponse = {
  text: string
  toolCalls?: readonly ToolCall[]
  usage?: TokenUsage
}

export interface ModelAdapter {
  complete(request: ModelRequest): Promise<ModelResponse>
}

export const EvaluationFindingSchema = z.object({
  id: z.string().min(1),
  blocking: z.boolean(),
  summary: z.string().min(1),
  lesson: z.string().min(1).optional(),
})
export type EvaluationFinding = z.infer<typeof EvaluationFindingSchema>

export const EvaluationVerdictSchema = z.object({
  approved: z.boolean(),
  findings: z.array(EvaluationFindingSchema).default([]),
})
export type EvaluationVerdict = z.infer<typeof EvaluationVerdictSchema>

export type GateDecision = {
  approved: boolean
  note?: string
}

export type GateHandler = (policy: PolicyGate, context: { goalId: string; workflowId: string; summary: string }) => Promise<GateDecision>

export type StageStatus = 'passed' | 'failed' | 'escalated' | 'denied' | 'timed_out'

export type StageResult = {
  stageId: string
  kind: string
  status: StageStatus
  rounds: number
  outputs: readonly { agentId: string; text: string }[]
  findings: readonly EvaluationFinding[]
  lessonsRecorded: number
  elapsedMs: number
  error?: string
}

export type RunReport = {
  ok: boolean
  packId: string
  workflowId: string
  goalId: string
  status: 'completed' | 'escalated' | 'denied' | 'failed'
  stages: readonly StageResult[]
  lessonsRecorded: number
  totalElapsedMs: number
}

export type RunWorkflowOptions = {
  pack: DomainPack
  workflowId: string
  goalId: string
  input: string
  model: ModelAdapter
  memory: MemoryStore
  gateHandler?: GateHandler
  lessonKind?: string
  now?: () => number
}

export type OpenAiCompatConfig = {
  baseUrl: string
  apiKey?: string
  models: Readonly<Record<ModelTier, string>>
  fetchFn?: typeof fetch
}
