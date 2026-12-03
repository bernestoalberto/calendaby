import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import type { CliIo, CliResult } from './cli.model.ts'
import { parsePack } from './core/validate.ts'

const USAGE = 'Usage: node tools/orchestration/cli.ts validate --pack <path>'
const DEFAULT_IO: CliIo = { readFile: (p) => readFile(p, 'utf8') }

function readFlag(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag)
  if (index === -1) return undefined
  const value = args[index + 1]
  return value && !value.startsWith('--') ? value : undefined
}

async function runValidate(args: readonly string[], io: CliIo): Promise<CliResult> {
  const packPath = readFlag(args, '--pack')
  if (!packPath) return { code: 2, output: `Missing --pack <path>.\n${USAGE}` }

  let text: string
  try {
    text = await io.readFile(packPath)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { code: 2, output: `Could not read pack "${packPath}": ${detail}` }
  }

  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(text)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    return { code: 2, output: `Invalid JSON in "${packPath}": ${detail}` }
  }

  const result = parsePack(parsedJson)
  if (!result.ok) {
    const lines = result.issues.map((issue) => `- [${issue.code}] ${issue.path}: ${issue.message}`)
    return { code: 1, output: `Pack validation failed (${result.issues.length} issue(s)):\n${lines.join('\n')}` }
  }

  const { pack } = result
  return {
    code: 0,
    output: `Valid pack "${pack.id}" v${pack.version} (${pack.agents.length} agents, ${pack.workflows.length} workflows).`,
  }
}

export async function runCli(argv: readonly string[], io: CliIo = DEFAULT_IO): Promise<CliResult> {
  const [command, ...rest] = argv
  if (command === 'validate') return runValidate(rest, io)
  return { code: 2, output: `Unknown command "${command ?? ''}".\n${USAGE}` }
}

const isEntrypoint = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]

if (isEntrypoint) {
  const result = await runCli(process.argv.slice(2))
  process.stdout.write(`${result.output}\n`)
  process.exitCode = result.code
}
