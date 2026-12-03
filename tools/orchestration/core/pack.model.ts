import { z } from 'zod'

export const SLUG_PATTERN = /^[a-z][a-z0-9-]{0,63}$/
export const NAMESPACE_PATTERN = /^[a-z][a-z0-9_]{0,31}$/
export const CAPABILITY_PATTERN = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)*$/

export const Slug = z.string().regex(SLUG_PATTERN, 'must be a lowercase slug (a-z, 0-9, -), max 64 chars')
export const Namespace = z.string().regex(NAMESPACE_PATTERN, 'must be a lowercase identifier (a-z, 0-9, _), max 32 chars')
export const Capability = z.string().regex(CAPABILITY_PATTERN, 'must be a dotted lowercase capability name (e.g. files.read)')

export const ModelTier = z.enum(['fast', 'balanced', 'reasoning'])
export type ModelTier = z.infer<typeof ModelTier>

export const ArtifactKindSchema = z.strictObject({
  id: Slug,
  description: z.string().min(1).max(300),
  maxLength: z.int().min(100).max(50_000).default(6000),
  ttlHours: z.int().min(1).max(8760).nullable().default(null),
  addressed: z.boolean().default(false),
  privateToAuthor: z.boolean().default(false),
  crossGoal: z.boolean().default(false),
  untrustedHeadingForRoles: z.array(Slug).default([]),
})
export type ArtifactKind = z.infer<typeof ArtifactKindSchema>

export const RoleDefinitionSchema = z.strictObject({
  id: Slug,
  description: z.string().min(1).max(300),
  loginGroup: Namespace,
  reads: z.array(Slug),
  writes: z.array(Slug),
  canExpireMemory: z.boolean().default(false),
})
export type RoleDefinition = z.infer<typeof RoleDefinitionSchema>

export const AgentDefinitionSchema = z.strictObject({
  id: Slug,
  role: Slug,
  description: z.string().min(1).max(300),
  instructions: z.string().min(1).max(20_000).optional(),
  instructionsFile: z.string().min(1).max(256).optional(),
  capabilities: z.array(Capability).default([]),
  skills: z.array(z.string().min(1).max(128)).default([]),
  mutates: z.boolean().default(false),
  resources: z.array(Slug).default([]),
  timeoutSeconds: z.int().min(10).max(3600).default(300),
  warnAtSeconds: z.int().min(5).max(3599).default(240),
  modelTier: ModelTier.default('balanced'),
})
export type AgentDefinition = z.infer<typeof AgentDefinitionSchema>

export const EvaluationPairSchema = z.strictObject({
  id: Slug,
  workers: z.array(Slug).min(1),
  evaluators: z.array(Slug).min(1),
  maxRounds: z.int().min(1).max(10).default(2),
})
export type EvaluationPair = z.infer<typeof EvaluationPairSchema>

export const PolicyGateSchema = z.strictObject({
  id: Slug,
  description: z.string().min(1).max(400),
  requireOwnerApproval: z.boolean().default(true),
})
export type PolicyGate = z.infer<typeof PolicyGateSchema>

export const GuardRuleSchema = z.strictObject({
  label: z.string().min(1).max(80),
  pattern: z.string().min(1).max(500),
  flags: z.string().regex(/^[gimsuy]*$/).default('i'),
})
export type GuardRule = z.infer<typeof GuardRuleSchema>

export const CleanupRuleSchema = z.strictObject({
  id: Slug,
  description: z.string().min(1).max(300),
  scratchPatterns: z.array(z.string().min(1).max(128)).default([]),
})
export type CleanupRule = z.infer<typeof CleanupRuleSchema>

const StageBase = {
  id: Slug,
  description: z.string().min(1).max(300).optional(),
  onFail: Slug.optional(),
}

export const SingleStageSchema = z.strictObject({
  ...StageBase,
  kind: z.literal('single'),
  agent: Slug,
})

export const ParallelStageSchema = z.strictObject({
  ...StageBase,
  kind: z.literal('parallel'),
  agents: z.array(Slug).min(1),
})

export const FanoutStageSchema = z.strictObject({
  ...StageBase,
  kind: z.literal('fanout'),
  agent: Slug,
  items: z.array(z.string().min(1).max(200)).min(1),
})

export const EvaluateStageSchema = z.strictObject({
  ...StageBase,
  kind: z.literal('evaluate'),
  pair: Slug,
})

export const GateStageSchema = z.strictObject({
  ...StageBase,
  kind: z.literal('gate'),
  policy: Slug,
})

export const StageDefinitionSchema = z.discriminatedUnion('kind', [
  SingleStageSchema,
  ParallelStageSchema,
  FanoutStageSchema,
  EvaluateStageSchema,
  GateStageSchema,
])
export type StageDefinition = z.infer<typeof StageDefinitionSchema>

export const WorkflowDefinitionSchema = z.strictObject({
  id: Slug,
  description: z.string().min(1).max(400),
  stages: z.array(StageDefinitionSchema).min(1),
})
export type WorkflowDefinition = z.infer<typeof WorkflowDefinitionSchema>

export const DomainPackSchema = z.strictObject({
  schemaVersion: z.literal(1),
  id: Slug,
  name: z.string().min(1).max(120),
  version: z.string().regex(/^\d+\.\d+\.\d+$/, 'must be semver (x.y.z)'),
  namespace: Namespace,
  description: z.string().min(1).max(500),
  coordinator: Slug,
  roles: z.array(RoleDefinitionSchema).min(1),
  artifacts: z.array(ArtifactKindSchema).min(1),
  agents: z.array(AgentDefinitionSchema).min(1),
  pairs: z.array(EvaluationPairSchema).default([]),
  policies: z.array(PolicyGateSchema).default([]),
  guardRules: z.array(GuardRuleSchema).default([]),
  cleanup: z.array(CleanupRuleSchema).default([]),
  workflows: z.array(WorkflowDefinitionSchema).min(1),
})
export type DomainPack = z.infer<typeof DomainPackSchema>

export type ValidationIssue = {
  code: string
  path: string
  message: string
}

export type ValidationResult =
  | { ok: true; pack: DomainPack }
  | { ok: false; issues: readonly ValidationIssue[] }
