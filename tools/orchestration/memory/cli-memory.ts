import { z } from 'zod'
import type { CliIo, CliResult } from '../cli.model.ts'
import type { DomainPack } from '../core/pack.model.ts'
import { createMemoryPolicy } from './access.ts'
import { openPostgresDb } from './db.ts'
import { createOllamaEmbed } from './embed.ts'
import { createPostgresMemoryStore } from './postgres-store.ts'

const MEMORY_USAGE = [
  'Usage:',
  '  node tools/orchestration/cli.ts memory remember [--pack <path>] --agent <name> --goal <id> --kind <kind> [--task <slug>] [--to <agent>]   (body on stdin)',
  '  node tools/orchestration/cli.ts memory recall   [--pack <path>] --agent <name> --goal <id> [--query "<text>"] [--limit 5]',
  '  node tools/orchestration/cli.ts memory expire   [--pack <path>] --agent <name> --goal <id>',
  '  node tools/orchestration/cli.ts memory seed-lessons [--pack <path>] --file <lessons.json> --goal <id>',
  '  node tools/orchestration/cli.ts memory health   [--pack <path>]',
].join('\n')

const LessonsSeedSchema = z.array(z.string().min(1).max(6000)).min(1)

function readFlag(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index === -1) return undefined
  const value = args[index + 1]
  return value && !value.startsWith('--') ? value : undefined
}

function stripBody(raw: string): string {
  const noBom = raw.startsWith('\uFEFF') ? raw.slice(1) : raw
  return noBom.endsWith('\n') ? noBom.slice(0, -1).replace(/\r$/, '') : noBom
}

async function withStore<T>(
  pack: DomainPack,
  agent: string,
  io: CliIo,
  run: (store: ReturnType<typeof createPostgresMemoryStore>) => Promise<T>,
): Promise<{ ok: true; value: T } | { ok: false; result: CliResult }> {
  const policy = createMemoryPolicy(pack)
  const role = policy.roleOf(agent)
  const login = policy.loginOf(agent)
  if (!role || !login) return { ok: false, result: { code: 2, output: `Unknown agent "${agent}" in pack "${pack.id}".` } }

  const envVar = policy.urlVariable(role.loginGroup)
  const url = (io.env ?? process.env)[envVar]
  if (!url) {
    return { ok: false, result: { code: 0, output: `MEMORY UNAVAILABLE: environment variable ${envVar} is not set.` } }
  }

  const openFn = io.openDb ?? openPostgresDb
  let db: Awaited<ReturnType<typeof openPostgresDb>>
  try {
    db = await openFn(url, pack.namespace, agent, login)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { ok: false, result: { code: 0, output: `MEMORY UNAVAILABLE: ${detail}` } }
  }

  try {
    const store = createPostgresMemoryStore(pack, { db, embed: io.embed ?? createOllamaEmbed() })
    return { ok: true, value: await run(store) }
  } finally {
    await db.close().catch(() => undefined)
  }
}

async function runRemember(pack: DomainPack, args: readonly string[], io: CliIo): Promise<CliResult> {
  const agent = readFlag(args, '--agent')
  const goal = readFlag(args, '--goal')
  const kind = readFlag(args, '--kind')
  if (!agent || !goal || !kind) return { code: 2, output: `Missing --agent, --goal, or --kind.\n${MEMORY_USAGE}` }
  if (!io.readStdin) return { code: 2, output: 'readStdin is not configured.' }
  const body = stripBody(await io.readStdin())

  const opened = await withStore(pack, agent, io, (store) =>
    store.remember({ agent, goal, kind, task: readFlag(args, '--task'), to: readFlag(args, '--to'), body }),
  )
  if (!opened.ok) return opened.result
  const res = opened.value
  if (res.ok) return { code: 0, output: res.embedded ? 'Stored.' : 'Stored (without embedding).' }
  if ('unavailable' in res) return { code: 0, output: res.message }
  return { code: 2, output: `Refused: ${res.reason}` }
}

async function runRecall(pack: DomainPack, args: readonly string[], io: CliIo): Promise<CliResult> {
  const agent = readFlag(args, '--agent')
  const goal = readFlag(args, '--goal')
  if (!agent || !goal) return { code: 2, output: `Missing --agent or --goal.\n${MEMORY_USAGE}` }
  const limitRaw = readFlag(args, '--limit')
  const limit = limitRaw === undefined ? 5 : Number(limitRaw)

  const opened = await withStore(pack, agent, io, (store) =>
    store.recall({ agent, goal, query: readFlag(args, '--query'), limit }),
  )
  if (!opened.ok) return opened.result
  const res = opened.value
  if (!res.ok) return 'unavailable' in res ? { code: 0, output: res.message } : { code: 2, output: `Refused: ${res.reason}` }

  const blocks = res.entries.map((e) => `--- ${e.heading} (${e.entry.goal}) ---\n${e.entry.body}`)
  const noticeLines = res.notices.map((n) => `[notice] ${n}`)
  return { code: 0, output: [...noticeLines, ...blocks].join('\n\n') }
}

async function runExpire(pack: DomainPack, args: readonly string[], io: CliIo): Promise<CliResult> {
  const agent = readFlag(args, '--agent')
  const goal = readFlag(args, '--goal')
  if (!agent || !goal) return { code: 2, output: `Missing --agent or --goal.\n${MEMORY_USAGE}` }
  const opened = await withStore(pack, agent, io, (store) => store.expire({ agent, goal }))
  if (!opened.ok) return opened.result
  const res = opened.value
  if (res.ok) return { code: 0, output: `Expired ${res.deleted} entry(s).` }
  return 'unavailable' in res ? { code: 0, output: res.message } : { code: 2, output: `Refused: ${res.reason}` }
}

async function runSeedLessons(pack: DomainPack, args: readonly string[], io: CliIo): Promise<CliResult> {
  const filePath = readFlag(args, '--file')
  const goal = readFlag(args, '--goal')
  if (!filePath || !goal) return { code: 2, output: `Missing --file or --goal.\n${MEMORY_USAGE}` }

  let lessons: string[]
  try {
    lessons = LessonsSeedSchema.parse(JSON.parse(await io.readFile(filePath)))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { code: 2, output: `Invalid lessons file "${filePath}": ${detail}` }
  }

  const opened = await withStore(pack, pack.coordinator, io, async (store) => {
    const results = await Promise.all(
      lessons.map((body) => store.remember({ agent: pack.coordinator, goal, kind: 'lesson', body })),
    )
    const stored = results.filter((r) => r.ok).length
    const errors = results.flatMap((r) => (r.ok ? [] : ['unavailable' in r ? r.message : r.reason]))
    return { stored, errors }
  })
  if (!opened.ok) return opened.result
  const { stored, errors } = opened.value
  if (errors.length > 0) {
    return {
      code: 1,
      output: `Seeded ${stored}/${lessons.length} cross-goal lesson(s). First error: ${errors[0]}`,
    }
  }
  return { code: 0, output: `Seeded ${stored}/${lessons.length} cross-goal lesson(s) into RAG memory.` }
}

async function runHealth(pack: DomainPack, io: CliIo): Promise<CliResult> {
  const policy = createMemoryPolicy(pack)
  const seenGroups = new Set<string>()
  const probes: { group: string; agent: string }[] = []
  for (const agent of pack.agents) {
    const role = policy.roleOf(agent.id)
    if (!role || seenGroups.has(role.loginGroup)) continue
    seenGroups.add(role.loginGroup)
    probes.push({ group: role.loginGroup, agent: agent.id })
  }

  const env = io.env ?? process.env
  const openFn = io.openDb ?? openPostgresDb
  const checks = await Promise.all(
    probes.map(async ({ group, agent }) => {
      const envVar = policy.urlVariable(group)
      const url = env[envVar]
      const login = policy.loginOf(agent) ?? ''
      if (!url) return { ok: false, line: `FAIL ${group}: ${envVar} not set` }
      try {
        const db = await openFn(url, pack.namespace, agent, login)
        await db.close().catch(() => undefined)
        return { ok: true, line: `OK   ${group} (${login})` }
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error)
        return { ok: false, line: `FAIL ${group} (${login}): ${detail}` }
      }
    }),
  )

  let embedLine: { ok: boolean; line: string }
  try {
    const vec = await (io.embed ?? createOllamaEmbed())('health check', 'query')
    embedLine = { ok: vec.length > 0, line: `OK   embedder (dim=${vec.length})` }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    embedLine = { ok: false, line: `FAIL embedder: ${detail}` }
  }

  const all = [...checks, embedLine]
  return { code: all.every((c) => c.ok) ? 0 : 1, output: all.map((c) => c.line).join('\n') }
}

export async function runMemoryCli(pack: DomainPack, args: readonly string[], io: CliIo): Promise<CliResult> {
  const [action, ...rest] = args
  if (action === 'remember') return runRemember(pack, rest, io)
  if (action === 'recall') return runRecall(pack, rest, io)
  if (action === 'expire') return runExpire(pack, rest, io)
  if (action === 'seed-lessons') return runSeedLessons(pack, rest, io)
  if (action === 'health') return runHealth(pack, io)
  return { code: 2, output: `Unknown memory action "${action ?? ''}".\n${MEMORY_USAGE}` }
}
