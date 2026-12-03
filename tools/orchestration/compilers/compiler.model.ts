import { z } from 'zod'
import type { ModelTier } from '../core/pack.model.ts'

export const HarnessTargetSchema = z.enum(['claude-code', 'antigravity', 'generic-markdown'])
export type HarnessTarget = z.infer<typeof HarnessTargetSchema>

export type HarnessProfile = {
  target: HarnessTarget
  capabilityMap: Readonly<Record<string, readonly string[]>>
  modelMap: Readonly<Record<ModelTier, string | undefined>>
  orchestratorPath: string
  agentDir: string
  memoryCliCommand: string
}

export type CompiledFile = {
  path: string
  content: string
}

export type CompileOptions = {
  profile?: Partial<HarnessProfile>
  instructionsByAgent?: Readonly<Record<string, string>>
}

export type CompileResult = {
  target: HarnessTarget
  files: readonly CompiledFile[]
}

export type DriftEntry = {
  path: string
  status: 'missing' | 'changed'
}

export type DriftResult = {
  ok: boolean
  drifted: readonly DriftEntry[]
}
