import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const CODE_EXT = /\.(ts|tsx|mts|cts)$/
const TEST_OR_E2E = /(^e2e\/|\.test\.(ts|tsx)$|\.test-util\.ts$)/
const INLINE_TYPE_DECL = /^(?:export\s+)?(?:interface|type)\s+[A-Z]\w*/m

const GIT_PATHS =
  process.platform === 'win32'
    ? ['C:/Program Files/Git/cmd/git.exe', 'C:/Program Files (x86)/Git/cmd/git.exe']
    : ['/usr/bin/git', '/usr/local/bin/git']
const GIT_BIN = GIT_PATHS.find((p) => existsSync(p))
const NPX_CLI = [
  join(dirname(process.execPath), 'node_modules/npm/bin/npx-cli.js'),
  join(dirname(process.execPath), '../lib/node_modules/npm/bin/npx-cli.js'),
].find((p) => existsSync(p))
const NPX_BIN = join(dirname(process.execPath), process.platform === 'win32' ? 'npx.cmd' : 'npx')
const OXLINT_BIN = resolve('node_modules/oxlint/bin/oxlint')

function gitExec(args) {
  if (!GIT_BIN) return ''
  return execFileSync(GIT_BIN, args, { encoding: 'utf8' })
}

function changedFiles() {
  const tracked = gitExec(['diff', '--name-only', 'HEAD'])
  const untracked = gitExec(['ls-files', '--others', '--exclude-standard'])
  const all = new Set([...tracked.split(/\r?\n/), ...untracked.split(/\r?\n/)])
  return [...all].filter((f) => f && CODE_EXT.test(f) && existsSync(f))
}

function runOrExit(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: 'inherit' })
  if (res.status !== 0) process.exit(res.status ?? 1)
}

function runNpx(args) {
  if (NPX_CLI) {
    runOrExit(process.execPath, [NPX_CLI, ...args])
  } else {
    runOrExit(NPX_BIN, args)
  }
}

// 1. Repo-wide Fallow dead-code and duplication checks (fast: ~0.5s).
runNpx(['--yes', 'fallow', 'dead-code'])
runNpx(['--yes', 'fallow', 'dupes'])

// 2. SonarQube-equivalent oxlint rules + Rule 8 (*.model.ts) + S6772 JSX spacing on changed non-test files.
const files = changedFiles().filter((f) => !TEST_OR_E2E.test(f))
if (files.length > 0) {
  runOrExit(process.execPath, [
    OXLINT_BIN,
    '-D',
    'no-nested-ternary',
    '-D',
    'no-await-in-loop',
    '-D',
    'unicorn/no-array-push-push',
    '-D',
    'no-negated-condition',
    '-D',
    'unicorn/prefer-array-find',
    '-D',
    'jsx-a11y/prefer-tag-over-role',
    '-D',
    'react/prefer-read-only-props',
    ...files,
  ])

  const modelViolations = files.filter((f) => {
    if (f.endsWith('.model.ts')) return false
    const diff = gitExec(['diff', '-U0', 'HEAD', '--', f])
    const added = diff
      .split(/\r?\n/)
      .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
      .map((l) => l.slice(1))
      .join('\n')
    return INLINE_TYPE_DECL.test(added || readFileSync(f, 'utf8'))
  })
  if (modelViolations.length > 0) {
    console.error('Rule 8 violation: move interface/type declarations into a *.model.ts file:\n' + modelViolations.map((f) => `  - ${f}`).join('\n'))
    process.exit(1)
  }

  const spacingViolations = files.filter((f) => f.endsWith('.tsx') && /<\/span>\r?\n\s*[A-Za-z]/.test(readFileSync(f, 'utf8')))
  if (spacingViolations.length > 0) {
    console.error("SonarQube S6772: add {' '} after </span> before text on a new line:\n" + spacingViolations.map((f) => `  - ${f}`).join('\n'))
    process.exit(1)
  }
}

console.log(`Quality gate passed (${files.length} changed source file(s) checked).`)
