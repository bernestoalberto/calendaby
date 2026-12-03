import { canRead, canWrite, readableKinds, roleOf } from './access.ts'
import { insertFailure, unavailable } from './failure.ts'
import { guardBody } from './guard.ts'
import { Entry, ExpiredRow, ExpireInput, RecallInput, RememberInput, type AgentName, type Db, type ExpireResult, type Kind, type MemoryDeps, type Recalled, type RecallResult, type RememberResult } from './memory.model.ts'
import { EXPIRE_SQL, INSERT_ENTRY_SQL, RECALL_RECENT_SQL, RECALL_TEXT_SQL, RECALL_VECTOR_SQL } from './queries.sql.ts'

// In code, not the database: this is a development-only tool (see the plan). Unlisted kinds are kept.
const RETENTION_HOURS: Partial<Record<Kind, number>> = { note: 24, handoff: 720 }
const UNEMBEDDED_SLOTS = 3
const MAX_WORDS = 8

// The embedding prefixes are added by the Embed implementation, chosen by `purpose`.
async function tryEmbed({ embed }: MemoryDeps, text: string, purpose: 'query' | 'document'): Promise<string | null> {
  try {
    return JSON.stringify(await embed(text, purpose))
  } catch {
    // Memory works without the embedder; callers report the missing vector.
    return null
  }
}

export async function remember(input: unknown, deps: MemoryDeps): Promise<RememberResult> {
  const parsed = RememberInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
  const { agent, goal, kind, task, to, body } = parsed.data
  if (!canWrite(agent, kind)) return { ok: false, reason: `${agent} may not record a ${kind}` }
  // A slug can still be shaped like a key, so goal and task go through the same patterns.
  for (const text of [body, goal, task ?? '']) {
    const guarded = guardBody(kind, text)
    if (!guarded.ok) return guarded
  }
  const embedding = await tryEmbed(deps, body, 'document')
  try {
    await deps.db.query(INSERT_ENTRY_SQL, [goal, task ?? null, kind, agent, to ?? null, body, embedding, RETENTION_HOURS[kind] ?? null])
    return { ok: true, embedded: embedding !== null }
  } catch (error) {
    return insertFailure(error)
  }
}

function searchPatterns(query: string): string[] {
  const words = query.toLowerCase().split(/[^\p{L}\p{M}\p{N}_%\\]+/u)
  const usable = [...new Set(words.filter((word) => [...word].length >= 3))]
  const escape = (word: string) => word.replace(/[\\%_]/g, String.raw`\$&`)
  return usable.slice(0, MAX_WORDS).map((word) => '%' + escape(word) + '%')
}

function present(agent: AgentName, entry: Entry): Recalled {
  const unverified = entry.kind === 'handoff' && roleOf(agent) === 'reviewer'
  return { heading: `${unverified ? 'UNVERIFIED AUTHOR CLAIMS' : entry.kind} from ${entry.agent}`, entry }
}

async function search(input: unknown, deps: MemoryDeps): Promise<RecallResult> {
  const parsed = RecallInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
  const { agent, goal, limit } = parsed.data
  const query = parsed.data.query?.trim()
  const scope = [readableKinds(agent), goal, agent]
  const read = async (sql: string, ...rest: unknown[]) => (await deps.db.query(sql, [...scope, ...rest])).rows

  const notices: string[] = []
  let rows: unknown[]
  const patterns = searchPatterns(query ?? '')
  // Without a usable word there is nothing to rank by, and a vector search would hide unembedded rows.
  const vector = query && patterns.length ? await tryEmbed(deps, query, 'query') : null
  if (query && patterns.length && vector === null) notices.push('embedder unavailable: text search only')

  if (vector !== null) {
    const nearest = await read(RECALL_VECTOR_SQL, vector, limit)
    // One slot always stays for a vector hit; at limit 1 an unembedded match shows only if there is none.
    const slots = Math.min(UNEMBEDDED_SLOTS, Math.max(1, limit - 1))
    const unembedded = limit === 1 && nearest.length ? [] : await read(RECALL_TEXT_SQL, patterns, true, slots)
    rows = [...nearest.slice(0, limit - unembedded.length), ...unembedded]
  } else if (patterns.length) {
    rows = await read(RECALL_TEXT_SQL, patterns, false, limit)
  } else {
    rows = await read(RECALL_RECENT_SQL, limit)
  }

  // The SQL already filters; canRead repeats it so a query mistake cannot leak an entry.
  const parsedRows = rows.map((row) => Entry.safeParse(row))
  const entries = parsedRows.flatMap((result) => (result.success && canRead(agent, result.data) ? [result.data] : []))
  const unreadable = parsedRows.filter((result) => !result.success).length
  if (unreadable) notices.push(`skipped unreadable entries: ${unreadable}`)
  if (!entries.length) notices.push('nothing matched')
  return { ok: true, entries: entries.map((entry) => present(agent, entry)), notices }
}

export async function recall(input: unknown, deps: MemoryDeps): Promise<RecallResult> {
  try {
    return await search(input, deps)
  } catch (error) {
    return unavailable(error)
  }
}

export async function expire(input: unknown, { db }: { db: Db }): Promise<ExpireResult> {
  const parsed = ExpireInput.safeParse(input)
  if (!parsed.success) return { ok: false, reason: 'invalid arguments' }
  if (roleOf(parsed.data.agent) !== 'master') return { ok: false, reason: 'only master may expire' }
  try {
    const { rows } = await db.query(EXPIRE_SQL, [parsed.data.goal])
    return { ok: true, deleted: ExpiredRow.parse(rows[0]).memory_expire }
  } catch (error) {
    return unavailable(error)
  }
}
