import type { DomainPack } from '../core/pack.model.ts'
import { createMemoryPolicy } from './access.ts'
import { compileGuardRules, guardBody } from './guard.ts'
import {
  ExpireRequestSchema,
  RecallRequestSchema,
  RememberRequestSchema,
  type ExpireResult,
  type InMemoryOptions,
  type MemoryEntry,
  type MemoryStore,
  type RecallResult,
  type RememberResult,
} from './memory.model.ts'

const MAX_QUERY_WORDS = 8
const HOUR_MS = 3_600_000
const DEFAULT_NOW = () => new Date()

function queryWords(query: string): string[] {
  const words = query.toLowerCase().split(/[^\p{L}\p{M}\p{N}_]+/u)
  return [...new Set(words.filter((w) => [...w].length >= 3))].slice(0, MAX_QUERY_WORDS)
}

function matchesQuery(body: string, words: readonly string[]): boolean {
  if (words.length === 0) return true
  const lower = body.toLowerCase()
  return words.some((w) => lower.includes(w))
}

function isAlive(entry: MemoryEntry, now: Date): boolean {
  return entry.expires_at === null || entry.expires_at.getTime() > now.getTime()
}

/** Pack-driven in-memory store for tests and ephemeral workflows. */
export function createInMemoryStore(pack: DomainPack, options?: InMemoryOptions): MemoryStore {
  const policy = createMemoryPolicy(pack)
  const extraGuards = compileGuardRules(pack.guardRules)
  const nowFn = options?.now ?? DEFAULT_NOW
  const entries: MemoryEntry[] = []
  let nextId = 1

  const rememberSync = (input: unknown): RememberResult => {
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

    const createdAt = nowFn()
    const expiresAt = artifact.ttlHours === null ? null : new Date(createdAt.getTime() + artifact.ttlHours * HOUR_MS)
    entries.push({
      id: String(nextId++),
      goal,
      task: task ?? null,
      kind,
      agent,
      to_agent: to ?? null,
      body,
      created_at: createdAt,
      expires_at: expiresAt,
    })
    return { ok: true, embedded: false }
  }

  const recallSync = (input: unknown): RecallResult => {
    const parsed = RecallRequestSchema.safeParse(input)
    if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
    const { agent, goal, limit } = parsed.data
    if (!policy.agentOf(agent)) return { ok: false, reason: `unknown agent "${agent}"` }

    const now = nowFn()
    const crossGoal = new Set(policy.crossGoalKinds())
    const words = queryWords(parsed.data.query?.trim() ?? '')

    const visible = entries
      .filter((e) => isAlive(e, now))
      .filter((e) => e.goal === goal || crossGoal.has(e.kind))
      .filter((e) => policy.canRead(agent, e))
      .filter((e) => matchesQuery(e.body, words))
      .sort((a, b) => b.created_at.getTime() - a.created_at.getTime() || Number(b.id) - Number(a.id))
      .slice(0, limit)

    const notices = visible.length === 0 ? ['nothing matched'] : []
    return {
      ok: true,
      entries: visible.map((entry) => ({ heading: policy.headingFor(agent, entry), entry })),
      notices,
    }
  }

  const expireSync = (input: unknown): ExpireResult => {
    const parsed = ExpireRequestSchema.safeParse(input)
    if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
    if (!policy.canExpire(parsed.data.agent)) return { ok: false, reason: `${parsed.data.agent} may not expire memory` }

    const now = nowFn()
    const privateKinds = new Set(policy.privateKinds())
    let deleted = 0
    for (let i = entries.length - 1; i >= 0; i--) {
      const e = entries[i]
      const shouldDelete = (privateKinds.has(e.kind) && e.goal === parsed.data.goal) || !isAlive(e, now)
      if (shouldDelete) {
        entries.splice(i, 1)
        deleted++
      }
    }
    return { ok: true, deleted }
  }

  return {
    remember: (input) => Promise.resolve(rememberSync(input)),
    recall: (input) => Promise.resolve(recallSync(input)),
    expire: (input) => Promise.resolve(expireSync(input)),
  }
}
