import { z } from 'zod'
import { Slug } from '../core/pack.model.ts'

export const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Master control names goals YYYYMMDD-slug; any lowercase slug is accepted. */
export const GoalId = z.string().max(64).regex(SLUG_PATTERN, 'must be a lowercase goal slug')
export const TaskSlug = z.string().max(64).regex(SLUG_PATTERN, 'must be a lowercase task slug')

export const RememberRequestSchema = z.strictObject({
  agent: Slug,
  goal: GoalId,
  kind: Slug,
  task: TaskSlug.optional(),
  to: Slug.optional(),
  body: z.string().regex(/\S/, 'body must not be empty'),
})
export type RememberRequest = z.infer<typeof RememberRequestSchema>

export const RecallRequestSchema = z.strictObject({
  agent: Slug,
  goal: GoalId,
  query: z.string().optional(),
  limit: z.int().min(1).max(8).default(5),
})
export type RecallRequest = z.infer<typeof RecallRequestSchema>

export const ExpireRequestSchema = z.strictObject({
  agent: Slug,
  goal: GoalId,
})
export type ExpireRequest = z.infer<typeof ExpireRequestSchema>

export type MemoryEntry = {
  id: string
  goal: string
  task: string | null
  kind: string
  agent: string
  to_agent: string | null
  body: string
  created_at: Date
  expires_at: Date | null
}

export type EntryVisibility = Pick<MemoryEntry, 'kind' | 'agent' | 'to_agent'>

export type RecalledEntry = {
  heading: string
  entry: MemoryEntry
}

export type GuardResult = { ok: true } | { ok: false; reason: string }

export type SecretPattern = {
  label: string
  pattern: RegExp
  except?: readonly RegExp[]
}

export type Refusal = { ok: false; reason: string }
export type Unavailable = { ok: false; unavailable: true; reason: string; message: string }

export type RememberResult = { ok: true; embedded: boolean } | Refusal | Unavailable
export type RecallResult = { ok: true; entries: RecalledEntry[]; notices: string[] } | Refusal | Unavailable
export type ExpireResult = { ok: true; deleted: number } | Refusal | Unavailable

export interface MemoryStore {
  remember(input: unknown): Promise<RememberResult>
  recall(input: unknown): Promise<RecallResult>
  expire(input: unknown): Promise<ExpireResult>
}

export type GeneratedSchema = {
  databaseSql: string
  schemaSql: string
}

export type InMemoryOptions = {
  now?: () => Date
}
