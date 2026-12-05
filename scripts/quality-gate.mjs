import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const CODE_EXT = /\.(ts|tsx|mts|cts)$/
const TEST_OR_E2E = /(^e2e\/|\.test\.(ts|tsx)$|\.test-util\.ts$)/
const MODEL_FILE = /\.model\.ts$/
const INLINE_EXPORTED_TYPE = /^export\s+(?:interface|type)\s+[A-Z]\w*/m

function changedFiles() {
  const tracked = execFileSync('git', ['diff', '--name-only', 'HEAD'], { encoding: 'utf8' })
  const untracked = execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' })
  const all = new Set([...tracked.split(/\r?\n/), ...untracked.split(/\r?\n/)])
  return [...all].filter((f) => f && CODE_EXT.test(f) && existsSync(f))
}

function runOrExit(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32' })
  if (res.status !== 0) process.exit(res.status ?? 1)
}

// 1. Repo-wide Fallow dead-code and duplication checks (fast: ~0.5s).
runOrExit('npx', ['--yes', 'fallow', 'dead-code'])
runOrExit('npx', ['--yes', 'fallow', 'dupes'])

// 2. SonarQube-equivalent oxlint rules + Rule 8 (*.model.ts) on changed non-test files.
const files = changedFiles().filter((f) => !TEST_OR_E2E.test(f))
if (files.length > 0) {
  runOrExit('npx', [
    'oxlint',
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
    ...files,
  ])

  const modelViolations = files.filter((f) => {
    if (MODEL_FILE.test(f)) return false
    const diff = execFileSync('git', ['diff', '-U0', 'HEAD', '--', f], { encoding: 'utf8' })
    const added = diff
      .split(/\r?\n/)
      .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
      .map((l) => l.slice(1))
      .join('\n')
    return INLINE_EXPORTED_TYPE.test(added || readFileSync(f, 'utf8'))
  })
  if (modelViolations.length > 0) {
    console.error('Rule 8 violation: move exported interface/type into a *.model.ts file:\n' + modelViolations.map((f) => `  - ${f}`).join('\n'))
    process.exit(1)
  }
}

console.log(`Quality gate passed (${files.length} changed source file(s) checked).`)
