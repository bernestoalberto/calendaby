import { z } from 'zod'
import type { DomainPack } from '../core/pack.model.ts'
import { createMemoryPolicy } from './access.ts'
import { compileGuardRules, guardBody } from './guard.ts'
import {
  ExpireRequestSchema,
  RecallRequestSchema,
  RememberRequestSchema,
  type ExpireResult,
  type MemoryEntry,
  type MemoryStore,
  type RecallResult,
  type RememberResult,
} from './memory.model.ts'
import { EXPIRE_SQL, INSERT_ENTRY_SQL, RECALL_RECENT_SQL, RECALL_TEXT_SQL, RECALL_VECTOR_SQL } from './queries.sql.ts'

const MAX_WORDS = 8
const UNEMBEDDED_SLOTS = 3

export type SqlDb = {
  query: (sql: string, params: readonly unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }>
}

export type EmbedFn = (text: string, purpose: 'query' | 'document') => Promise<number[]>

export type PostgresMemoryDeps = {
  db: SqlDb
  embed?: EmbedFn
}

const EntryRowSchema = z.object({
  id: z.coerce.string(),
  goal: z.string(),
  task: z.string().nullable(),
  kind: z.string(),
  agent: z.string(),
  to_agent: z.string().nullable(),
  body: z.string(),
  created_at: z.coerce.date(),
  expires_at: z.coerce.date().nullable(),
})

const ExpiredRowSchema = z.object({ memory_expire: z.coerce.number().int().nonnegative() })

function searchPatterns(query: string): string[] {
  const words = query.toLowerCase().split(/[^\p{L}\p{M}\p{N}_%\\]+/u)
  const usable = [...new Set(words.filter((word) => [...word].length >= 3))]
  const escape = (word: string) => word.replace(/[\\%_]/g, String.raw`\$&`)
  return usable.slice(0, MAX_WORDS).map((word) => `%${escape(word)}%`)
}

async function tryEmbed(embed: EmbedFn | undefined, text: string, purpose: 'query' | 'document'): Promise<string | null> {
  if (!embed) return null
  try {
    return JSON.stringify(await embed(text, purpose))
  } catch {
    // Memory stays usable when the embedder is down.
    return null
  }
}

type ScopeRead = (sql: string, ...rest: unknown[]) => Promise<unknown[]>

async function fetchRecallRows(
  read: ScopeRead,
  vector: string | null,
  patterns: readonly string[],
  limit: number,
): Promise<unknown[]> {
  if (vector !== null) {
    const nearest = await read(RECALL_VECTOR_SQL, vector, limit)
    const slots = Math.min(UNEMBEDDED_SLOTS, Math.max(1, limit - 1))
    const unembedded = limit === 1 && nearest.length > 0 ? [] : await read(RECALL_TEXT_SQL, patterns, true, slots)
    return [...nearest.slice(0, limit - unembedded.length), ...unembedded]
  }
  if (patterns.length > 0) return read(RECALL_TEXT_SQL, patterns, false, limit)
  return read(RECALL_RECENT_SQL, limit)
}

/** Pack-driven Postgres + pgvector MemoryStore with zero hardcoded agent names, roles, or artifact kinds. */
export function createPostgresMemoryStore(pack: DomainPack, deps: PostgresMemoryDeps): MemoryStore {
  const policy = createMemoryPolicy(pack)
  const extraGuards = compileGuardRules(pack.guardRules)

  const remember = async (input: unknown): Promise<RememberResult> => {
    const parsed = RememberRequestSchema.safeParse(input)
    if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
    const { agent, goal, kind, task, to, body } = parsed.data
    const artifact = policy.artifactOf(kind)
    if (!policy.agentOf(agent) || !artifact) return { ok: false, reason: 'unknown agent or artifact kind' }
    if (!policy.canWrite(agent, kind)) return { ok: false, reason: `${agent} may not record a ${kind}` }
    if (artifact.addressed && (!to || !policy.agentOf(to))) return { ok: false, reason: `${kind} requires a valid --to agent` }
    if (!artifact.addressed && to !== undefined) return { ok: false, reason: `--to is forbidden for ${kind}` }

    for (const text of [body, goal, task ?? '']) {
      const check = guardBody(text, artifact.maxLength, extraGuards)
      if (!check.ok) return check
    }

    const embedding = await tryEmbed(deps.embed, body, 'document')
    try {
      await deps.db.query(INSERT_ENTRY_SQL, [goal, task ?? null, kind, agent, to ?? null, body, embedding, artifact.ttlHours])
      return { ok: true, embedded: embedding !== null }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { ok: false, unavailable: true, reason, message: `MEMORY UNAVAILABLE: ${reason}` }
    }
  }

  const recall = async (input: unknown): Promise<RecallResult> => {
    const parsed = RecallRequestSchema.safeParse(input)
    if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
    const { agent, goal, limit } = parsed.data
    if (!policy.agentOf(agent)) return { ok: false, reason: `unknown agent "${agent}"` }

    const query = parsed.data.query?.trim() ?? ''
    const scope = [
      policy.readableKinds(agent),
      goal,
      agent,
      policy.crossGoalKinds(),
      policy.addressedKinds(),
      policy.privateKinds(),
    ]
    const read: ScopeRead = async (sql, ...rest) => (await deps.db.query(sql, [...scope, ...rest])).rows

    const notices: string[] = []
    const patterns = searchPatterns(query)
    const vector = query && patterns.length > 0 ? await tryEmbed(deps.embed, query, 'query') : null
    if (query && patterns.length > 0 && vector === null) notices.push('embedder unavailable: text search only')

    try {
      const rows = await fetchRecallRows(read, vector, patterns, limit)
      const parsedRows = rows.map((row) => EntryRowSchema.safeParse(row))
      const entries: MemoryEntry[] = parsedRows.flatMap((r) => (r.success && policy.canRead(agent, r.data) ? [r.data] : []))
      const unreadable = parsedRows.filter((r) => !r.success).length
      if (unreadable > 0) notices.push(`skipped unreadable entries: ${unreadable}`)
      if (entries.length === 0) notices.push('nothing matched')
      return { ok: true, entries: entries.map((entry) => ({ heading: policy.headingFor(agent, entry), entry })), notices }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { ok: false, unavailable: true, reason, message: `MEMORY UNAVAILABLE: ${reason}` }
    }
  }

  const expire = async (input: unknown): Promise<ExpireResult> => {
    const parsed = ExpireRequestSchema.safeParse(input)
    if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
    if (!policy.canExpire(parsed.data.agent)) return { ok: false, reason: `${parsed.data.agent} may not expire memory` }
    try {
      const { rows } = await deps.db.query(EXPIRE_SQL, [parsed.data.goal])
      return { ok: true, deleted: ExpiredRowSchema.parse(rows[0]).memory_expire }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      return { ok: false, unavailable: true, reason, message: `MEMORY UNAVAILABLE: ${reason}` }
    }
  }

  return { remember, recall, expire }
}
