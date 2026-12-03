import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CliIo, CliResult } from './cli.model.ts'
import { HarnessTargetSchema, type HarnessTarget } from './compilers/compiler.model.ts'
import { checkDrift, compilePack } from './compilers/index.ts'
import type { DomainPack } from './core/pack.model.ts'
import { parsePack } from './core/validate.ts'
import { runMemoryCli } from './memory/cli-memory.ts'
import { generatePostgresSchema } from './memory/schema-gen.ts'

const DEFAULT_MEMORY_PACK = 'packs/calendaby-dev/pack.json'

const USAGE = [
  'Usage:',
  '  node tools/orchestration/cli.ts validate --pack <path>',
  '  node tools/orchestration/cli.ts sql-gen --pack <path> [--out <dir>]',
  '  node tools/orchestration/cli.ts compile --pack <path> --target <claude-code|antigravity|generic-markdown> --out <dir>',
  '  node tools/orchestration/cli.ts check-drift --pack <path> --target <claude-code|antigravity|generic-markdown> --out <dir>',
  '  node tools/orchestration/cli.ts memory <remember|recall|expire|seed-lessons> [--pack <path>] ...',
].join('\n')

async function readProcessStdin(): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : (chunk as Buffer))
  }
  return Buffer.concat(chunks).toString('utf8')
}

const DEFAULT_IO: CliIo = {
  readFile: (p) => readFile(p, 'utf8'),
  writeFile: async (p, content) => {
    await mkdir(dirname(p), { recursive: true })
    await writeFile(p, content, 'utf8')
  },
  readStdin: readProcessStdin,
}

function readFlag(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index === -1) return undefined
  const value = args[index + 1]
  return value && !value.startsWith('--') ? value : undefined
}

async function loadPack(
  args: readonly string[],
  io: CliIo,
  defaultPath?: string,
): Promise<{ ok: true; pack: DomainPack } | { ok: false; result: CliResult }> {
  const packPath = readFlag(args, '--pack') ?? defaultPath
  if (!packPath) return { ok: false, result: { code: 2, output: `Missing --pack <path>.\n${USAGE}` } }

  let text: string
  try {
    text = await io.readFile(packPath)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { ok: false, result: { code: 2, output: `Could not read pack "${packPath}": ${detail}` } }
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(text)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { ok: false, result: { code: 2, output: `Invalid JSON in "${packPath}": ${detail}` } }
  }

  const parsed = parsePack(parsedJson)
  if (!parsed.ok) {
    const lines = parsed.issues.map((issue) => `- [${issue.code}] ${issue.path}: ${issue.message}`)
    return { ok: false, result: { code: 1, output: `Pack validation failed (${parsed.issues.length} issue(s)):\n${lines.join('\n')}` } }
  }
  return { ok: true, pack: parsed.pack }
}

function readTarget(args: readonly string[]): { ok: true; target: HarnessTarget } | { ok: false; result: CliResult } {
  const raw = readFlag(args, '--target')
  const parsed = HarnessTargetSchema.safeParse(raw)
  if (!parsed.success) return { ok: false, result: { code: 2, output: `Invalid or missing --target.\n${USAGE}` } }
  return { ok: true, target: parsed.data }
}

async function runValidate(args: readonly string[], io: CliIo): Promise<CliResult> {
  const loaded = await loadPack(args, io)
  if (!loaded.ok) return loaded.result
  const { pack } = loaded
  return {
    code: 0,
    output: `Valid pack "${pack.id}" v${pack.version} (${pack.agents.length} agents, ${pack.workflows.length} workflows).`,
  }
}

async function runSqlGen(args: readonly string[], io: CliIo): Promise<CliResult> {
  const loaded = await loadPack(args, io)
  if (!loaded.ok) return loaded.result
  const { databaseSql, schemaSql } = generatePostgresSchema(loaded.pack)
  const outDir = readFlag(args, '--out')
  if (!outDir) {
    return { code: 0, output: `-- 01-database.sql\n${databaseSql}\n-- 02-schema.sql\n${schemaSql}` }
  }
  if (!io.writeFile) return { code: 2, output: 'writeFile is not configured in CliIo.' }
  const dbPath = join(outDir, '01-database.sql')
  const schemaPath = join(outDir, '02-schema.sql')
  await io.writeFile(dbPath, databaseSql)
  await io.writeFile(schemaPath, schemaSql)
  return { code: 0, output: `Generated ${dbPath} and ${schemaPath}.` }
}

async function runCompile(args: readonly string[], io: CliIo): Promise<CliResult> {
  const loaded = await loadPack(args, io)
  if (!loaded.ok) return loaded.result
  const target = readTarget(args)
  if (!target.ok) return target.result
  const outDir = readFlag(args, '--out')
  if (!outDir) return { code: 2, output: `Missing --out <dir>.\n${USAGE}` }
  if (!io.writeFile) return { code: 2, output: 'writeFile is not configured in CliIo.' }

  const compiled = compilePack(loaded.pack, target.target)
  const writer = io.writeFile
  await Promise.all(compiled.files.map((file) => writer(join(outDir, file.path), file.content)))
  return { code: 0, output: `Compiled ${compiled.files.length} file(s) for ${target.target} into ${outDir}.` }
}

async function runCheckDrift(args: readonly string[], io: CliIo): Promise<CliResult> {
  const loaded = await loadPack(args, io)
  if (!loaded.ok) return loaded.result
  const target = readTarget(args)
  if (!target.ok) return target.result
  const outDir = readFlag(args, '--out')
  if (!outDir) return { code: 2, output: `Missing --out <dir>.\n${USAGE}` }

  const compiled = compilePack(loaded.pack, target.target)
  const drift = await checkDrift(compiled, async (relativePath) => {
    try {
      return await io.readFile(join(outDir, relativePath))
    } catch {
      // Missing files are reported as drifted rather than throwing.
      return undefined
    }
  })
  if (drift.ok) return { code: 0, output: `No drift for ${target.target} (${compiled.files.length} file(s) match).` }
  const lines = drift.drifted.map((d) => `- [${d.status}] ${d.path}`)
  return { code: 1, output: `Drift detected (${drift.drifted.length} file(s)):\n${lines.join('\n')}` }
}

async function runMemory(args: readonly string[], io: CliIo): Promise<CliResult> {
  const loaded = await loadPack(args, io, DEFAULT_MEMORY_PACK)
  if (!loaded.ok) return loaded.result
  return runMemoryCli(loaded.pack, args, io)
}

export async function runCli(argv: readonly string[], io: CliIo = DEFAULT_IO): Promise<CliResult> {
  const [command, ...rest] = argv
  if (command === 'validate') return runValidate(rest, io)
  if (command === 'sql-gen') return runSqlGen(rest, io)
  if (command === 'compile') return runCompile(rest, io)
  if (command === 'check-drift') return runCheckDrift(rest, io)
  if (command === 'memory') return runMemory(rest, io)
  return { code: 2, output: `Unknown command "${command ?? ''}".\n${USAGE}` }
}

const isEntrypoint = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]

if (isEntrypoint) {
  const result = await runCli(process.argv.slice(2))
  process.stdout.write(`${result.output}\n`)
  process.exitCode = result.code
}
