import { z } from 'zod'

// The master session plus every definition in .claude/agents/. An unlisted name is refused.
export const AgentName = z.enum([
  'master',
  'planner',
  'implementer',
  'simplifier',
  'dead-code-remover',
  'plan-reviewer',
  'code-reviewer',
  'standards-reviewer',
  'check-auditor',
  'test-auditor',
  'lint-checker',
  'type-checker',
  'fallow-checker',
  'unit-tester',
  'e2e-tester',
  'regression-tester',
  'browser-tester',
])
export type AgentName = z.infer<typeof AgentName>

export type Role = 'master' | 'planner' | 'implementer' | 'reviewer' | 'tester'

export type Login = 'calendaby_master' | 'calendaby_author' | 'calendaby_reviewer' | 'calendaby_tester'

/** What openDb reads about the login it connected as. */
export const LoginRow = z.object({ current_user: z.string(), rolsuper: z.boolean(), rolbypassrls: z.boolean() })
export type LoginRow = z.infer<typeof LoginRow>

/** One login health checks: the agent it connects as and a row that login's insert policy allows. */
export type HealthProbe = { agent: AgentName; kind: Kind; hours: number | null }

export const Kind = z.enum(['spec', 'plan', 'decision', 'finding', 'handoff', 'note'])
export type Kind = z.infer<typeof Kind>

// Bounded and lowercase, so these fields cannot carry free text past the body guard.
const Goal = z.string().max(64).regex(/^\d{8}(-[a-z0-9]+)+$/)
const Task = z.string().max(64).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)

export const RememberInput = z
  .strictObject({ agent: AgentName, goal: Goal, kind: Kind, task: Task.optional(), to: AgentName.optional(), body: z.string().regex(/\S/) })
  .refine((input) => (input.kind === 'handoff') === (input.to !== undefined), {
    path: ['to'],
    message: '--to is required for a handoff and forbidden otherwise',
  })
export type RememberInput = z.infer<typeof RememberInput>

export const RecallInput = z.strictObject({ agent: AgentName, goal: Goal, query: z.string().optional(), limit: z.int().min(1).max(8).default(5) })
export type RecallInput = z.infer<typeof RecallInput>

export const ExpireInput = z.strictObject({ agent: AgentName, goal: Goal })
export type ExpireInput = z.infer<typeof ExpireInput>

/** A stored row as read back; Postgres returns a bigint id as a string. */
export const Entry = z.object({
  id: z.string(),
  goal: z.string(),
  task: z.string().nullable(),
  kind: Kind,
  agent: AgentName,
  to_agent: AgentName.nullable(),
  body: z.string(),
  created_at: z.date(),
  expires_at: z.date().nullable(),
})
export type Entry = z.infer<typeof Entry>

/** What memory_expire returns; Postgres sends a bigint as a string. */
export const ExpiredRow = z.object({ memory_expire: z.coerce.number().int().nonnegative() })

export type Db = {
  query: (sql: string, params: readonly unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }>
}

export type Embed = (text: string, purpose: 'query' | 'document') => Promise<number[]>

/** What one role may see and record. Note ownership and handoff addressing are checked per entry. */
export type Access = { reads: readonly Kind[]; writes: readonly Kind[] }

/** One row of the plan's Access table, as the tests state it. */
export type AccessExpectation = { agents: AgentName[]; reads: Kind[]; writes: Kind[] }

export type EntryVisibility = Pick<Entry, 'kind' | 'agent' | 'to_agent'>

export type GuardResult = { ok: true } | { ok: false; reason: string }

/** A match is ignored when one of `except` matches the text starting where it starts. */
export type SecretPattern = { label: string; pattern: RegExp; except?: readonly RegExp[] }

export type MemoryDeps = { db: Db; embed: Embed }

export type Refusal = { ok: false; reason: string }

export type RememberResult = { ok: true; embedded: boolean } | Refusal | Unavailable

export type Recalled = { heading: string; entry: Entry }

export type RecallResult = { ok: true; entries: Recalled[]; notices: string[] } | Refusal | Unavailable

/** One statement a test's stand-in Db received. */
export type FakeCall = { sql: string; params: readonly unknown[] }

export type Unavailable = { ok: false; unavailable: true; reason: string; message: string }

export type ExpireResult = { ok: true; deleted: number } | Refusal | Unavailable

export type ClientConfig = { connectionString: string; connectionTimeoutMillis: number; query_timeout: number; ssl: false }

export type DbClient = {
  on: (event: 'error', listener: () => void) => unknown
  connect: () => Promise<unknown>
  query: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[]; rowCount: number | null }>
  end: () => Promise<void>
}

export type OpenDb = Db & { close: () => Promise<void> }

export type CliCommand = { name: 'remember' | 'recall' | 'expire' | 'health'; input: Record<string, unknown> }

/** openDb and embed default to the real ones; tests pass stand-ins. */
export type CliIo = {
  env: Record<string, string | undefined>
  readBody: () => Promise<string>
  openDb?: (url: string, agent: AgentName) => Promise<OpenDb>
  embed?: Embed
}

export type CliResult = { code: 0 | 1 | 2; output: string }

export type CliModules = typeof import('./memory.ts') &
  typeof import('./access.ts') &
  Pick<typeof import('./memory.model.ts'), 'AgentName'> &
  typeof import('./db.ts') &
  typeof import('./embed.ts') &
  typeof import('./failure.ts') &
  typeof import('./queries.sql.ts')

/** The front matter of one file in .claude/agents/ that the definition test reads. */
export type AgentDefinition = { file: string; name: string; tools: string[] }
