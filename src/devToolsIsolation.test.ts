import { readdirSync,readFileSync } from 'node:fs'
import { extname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// tools/ holds development-only programs (docs/PLAN_AGENT_MEMORY.md): the app must never load them or reach their database.
// This covers module loads and links only, not spawn, Worker or paths built at runtime.

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SELF = 'src/devToolsIsolation.test.ts'
const DB_VARIABLE_PREFIX = 'CALENDABY_MEMORY_DB'
const SOURCE_DIRS = ['src', 'api', 'agent', 'backend', 'scripts']
const SOURCE_FILES = ['index.html', 'vite.config.ts', 'capacitor.config.json']
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs'])
/** The quoted path after `from`, `import`, `require(`, either `resolve(` or `new URL(`, past any comments. */
const LOAD = /(?:\bfrom|\bimport(?:\.meta\.resolve)?|\brequire(?:\.resolve)?\s*\(|\bnew\s+URL\s*\()\s*\(?(?:\s|\/\*[\s\S]*?\*\/|\/\/[^\n]*\n)*(['"`])([^'"`\n]+)\1/g
/** The argument of `glob(`: one quoted pattern or an array of them. */
const GLOB = /\bglob\s*(?:<[^()]*>)?\s*\(\s*(\[(?:[^\]'"`]|'[^'\n]*'|"[^"\n]*"|`[^`\n]*`)*\]|'[^'\n]*'|"[^"\n]*"|`[^`\n]*`)/g
const QUOTED = /(['"`])([^'"`\n]+)\1/g
const HTML_LINK = /\b(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'`=<>]+))/gi
const SCHEME = /^(?:[a-z][a-z0-9+.-]*:|#)/i

/** What is wrong with one file; `file` is relative to the repo root, with forward slashes. */
function violations(file: string, text: string): string[] {
  const found = [...text.matchAll(LOAD)].map((match) => match[2])
  for (const [, argument] of text.matchAll(GLOB)) {
    found.push(...[...argument.matchAll(QUOTED)].map((match) => match[2]))
  }
  if (file.endsWith('.html')) {
    for (const [, double, single, bare] of text.matchAll(HTML_LINK)) {
      const link = double ?? single ?? bare
      // A browser reads href="tools/x" as relative, unlike a bare module name.
      if (!SCHEME.test(link)) found.push(link.startsWith('/') ? link : `./${link}`)
    }
  }
  const bad = found.filter((specifier) => reachesTools(file, specifier))
  if (text.includes(DB_VARIABLE_PREFIX)) bad.push(DB_VARIABLE_PREFIX)
  return bad
}

function reachesTools(file: string, specifier: string): boolean {
  // A bare name is a package, not a path.
  if (!specifier.startsWith('.') && !specifier.startsWith('/')) return false
  const from = specifier.startsWith('/') ? '.' : posix.dirname(file)
  const target = posix.join(from, specifier)
  return target === 'tools' || target.startsWith('tools/')
}

/** The source files under one directory, as paths relative to the root. */
function sourceFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    // Dot entries and node_modules are not our code (agent/ holds .venv and .env).
    if (entry.name.startsWith('.') || entry.name === 'node_modules') return []
    const path = `${dir}/${entry.name}`
    if (entry.isDirectory()) return sourceFiles(path)
    return SOURCE_EXTENSIONS.has(extname(entry.name)) && path !== SELF ? [path] : []
  })
}

const read = (file: string) => readFileSync(join(ROOT, file), 'utf8')

describe('the detector', () => {
  it.each([
    ['static import', 'src/ui/a.ts', `import { recall } from '../../tools/agent-memory/memory.ts'`],
    ['re-export', 'src/a.ts', `export * from '../tools/agent-memory/memory.ts'`],
    ['side-effect import', 'api/a.ts', `import "../tools/agent-memory/cli.ts"`],
    ['dynamic import', 'backend/a.ts', `await import('../tools/agent-memory/db.ts')`],
    ['commented dynamic import', 'src/a.ts', `import(/* @vite-ignore */ '/tools/agent-memory/db.ts')`],
    ['template import', 'src/a.ts', 'import(`../tools/${name}.ts`)'],
    ['require', 'scripts/a.cjs', `require('../tools/agent-memory/db.ts')`],
    ['glob', 'src/a.ts', `import.meta.glob('../tools/**/*.ts')`],
    ['URL load', 'src/a.ts', `new Worker(new URL('../tools/w.ts', import.meta.url))`],
    ['root-absolute import', 'src/a.ts', `import x from '/tools/x.ts'`],
    ['detour', 'src/a.ts', `import x from './ui/../../tools/x.ts'`],
    ['HTML script', 'index.html', `<script type="module" src="/tools/agent-memory/cli.ts"></script>`],
    ['HTML relative link', 'index.html', `<link rel="preload" href='tools/x.js'>`],
    ['HTML inline import', 'index.html', `<script type="module">import './tools/x.js'</script>`],
    ['database variable', 'backend/a.ts', `const url = process.env.CALENDABY_MEMORY_DB_URL`],
    ['per-login database variable', 'api/a.ts', `process.env.CALENDABY_MEMORY_DB_URL_MASTER`],
    ['database variable prefix', 'src/a.ts', `env['CALENDABY_MEMORY_DB_' + name]`],
    ['later glob array entry', 'src/a.ts', `import.meta.glob(['./ui/*.ts', '../tools/*.ts'])`],
    ['require.resolve', 'scripts/a.cjs', `require.resolve('../tools/db.ts')`],
    ['import.meta.resolve', 'src/a.ts', `import.meta.resolve('../tools/db.ts')`],
    ['typed glob', 'src/a.ts', `import.meta.glob<Record<string, string>>('../tools/*.ts')`],
    ['import under a comment line', 'src/a.ts', `import(\r\n  // why\r\n  '../tools/db.ts'\r\n)`],
    ['unquoted HTML src', 'index.html', `<script src=/tools/cli.js></script>`],
    ['unquoted HTML href', 'index.html', `<link href=tools/x.css>`],
  ])('flags a %s', (_name, file, text) => {
    expect(violations(file, text)).toHaveLength(1)
  })

  it.each([
    ['folder named tools inside src', 'src/a.ts', `import x from './tools/x.ts'`],
    ['package with tools in its name', 'agent/a.ts', `import { tools } from 'ai/tools'`],
    ['the bare word', 'src/a.ts', `const tools = ['tools/']`],
    ['external link', 'index.html', `<a href="https://example.com/tools/">x</a>`],
    ['exclude glob', 'vite.config.ts', `exclude: ['tools/**'], ignored: ['**/tools/**']`],
  ])('allows a %s', (_name, file, text) => {
    expect(violations(file, text)).toEqual([])
  })
})

describe('the app', () => {
  it('neither loads tools/ nor reads its database variable', () => {
    const files = [...SOURCE_FILES, ...SOURCE_DIRS.flatMap(sourceFiles)]
    // Guards against a scan that passes because it read nothing.
    expect(files).toContain('src/main.tsx')
    expect(files.flatMap((file) => violations(file, read(file)).map((bad) => `${file}: ${bad}`))).toEqual([])
  })

  it('does not depend on pg', () => {
    const manifest = JSON.parse(read('package.json')) as Record<string, object | undefined>
    const names = Object.keys({ ...manifest.dependencies, ...manifest.devDependencies, ...manifest.optionalDependencies, ...manifest.peerDependencies })
    expect(names).toContain('react')
    expect(names).not.toContain('pg')
  })
})
