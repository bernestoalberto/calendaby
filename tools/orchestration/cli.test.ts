import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { runCli } from './cli.ts'

const VALID_JSON = JSON.stringify({
  schemaVersion: 1,
  id: 'mini-ops',
  name: 'Mini Ops',
  version: '0.1.0',
  namespace: 'mini_ops',
  description: 'Minimal valid pack.',
  coordinator: 'lead',
  roles: [{ id: 'coord', description: 'Coordinator', loginGroup: 'coord', reads: ['note'], writes: ['note'], canExpireMemory: true }],
  artifacts: [{ id: 'note', description: 'Private note', ttlHours: 24, privateToAuthor: true }],
  agents: [{ id: 'lead', role: 'coord', description: 'Lead', instructions: 'Run workflow.' }],
  workflows: [{ id: 'main', description: 'Main flow', stages: [{ id: 'step-1', kind: 'single', agent: 'lead' }] }],
})

describe('cli validate', () => {
  it('returns 0 for a valid pack', async () => {
    const result = await runCli(['validate', '--pack', 'pack.json'], { readFile: async () => VALID_JSON })
    assert.equal(result.code, 0)
    assert.match(result.output, /Valid pack "mini-ops"/)
  })

  it('returns 1 with issue list for an invalid pack', async () => {
    const bad = JSON.stringify({ schemaVersion: 1, id: 'BAD' })
    const result = await runCli(['validate', '--pack', 'bad.json'], { readFile: async () => bad })
    assert.equal(result.code, 1)
    assert.match(result.output, /Pack validation failed/)
  })

  it('returns 2 on invalid JSON, missing flag, or unknown command', async () => {
    const badJson = await runCli(['validate', '--pack', 'x.json'], { readFile: async () => '{not-json' })
    assert.equal(badJson.code, 2)
    assert.match(badJson.output, /Invalid JSON/)

    const missingFlag = await runCli(['validate'], { readFile: async () => VALID_JSON })
    assert.equal(missingFlag.code, 2)

    const unknown = await runCli(['nope'], { readFile: async () => VALID_JSON })
    assert.equal(unknown.code, 2)
  })

  it('generates Postgres SQL via sql-gen to stdout or --out', async () => {
    const stdout = await runCli(['sql-gen', '--pack', 'pack.json'], { readFile: async () => VALID_JSON })
    assert.equal(stdout.code, 0)
    assert.match(stdout.output, /CREATE DATABASE mini_ops_memory/)
    assert.match(stdout.output, /CREATE POLICY coord_insert/)

    const written = new Map<string, string>()
    const toDir = await runCli(['sql-gen', '--pack', 'pack.json', '--out', 'sql-out'], {
      readFile: async () => VALID_JSON,
      writeFile: async (p, content) => {
        written.set(p.replaceAll('\\', '/'), content)
      },
    })
    assert.equal(toDir.code, 0)
    assert.equal(written.has('sql-out/01-database.sql'), true)
    assert.equal(written.has('sql-out/02-schema.sql'), true)
  })

  it('compiles a pack and verifies check-drift via CLI', async () => {
    const files = new Map<string, string>([['pack.json', VALID_JSON]])
    const io = {
      readFile: async (p: string) => {
        const hit = files.get(p.replaceAll('\\', '/'))
        if (hit === undefined) throw new Error(`missing ${p}`)
        return hit
      },
      writeFile: async (p: string, content: string) => {
        files.set(p.replaceAll('\\', '/'), content)
      },
    }

    const compiled = await runCli(['compile', '--pack', 'pack.json', '--target', 'generic-markdown', '--out', 'out'], io)
    assert.equal(compiled.code, 0)
    assert.equal(files.has('out/ORCHESTRATION.md'), true)

    const clean = await runCli(['check-drift', '--pack', 'pack.json', '--target', 'generic-markdown', '--out', 'out'], io)
    assert.equal(clean.code, 0)

    files.set('out/ORCHESTRATION.md', 'tampered')
    const dirty = await runCli(['check-drift', '--pack', 'pack.json', '--target', 'generic-markdown', '--out', 'out'], io)
    assert.equal(dirty.code, 1)
    assert.match(dirty.output, /Drift detected/)
  })

  it('recalls with the command form the agent definitions give, and says which argument is wrong', async () => {
    const io = {
      readFile: () => Promise.resolve(VALID_JSON),
      env: { MINI_OPS_MEMORY_DB_URL_COORD: 'postgresql://mini_ops_coord:x@127.0.0.1:5439/mini_ops_memory' },
      openDb: () => Promise.resolve({ query: () => Promise.resolve({ rows: [], rowCount: 0 }), close: () => Promise.resolve() }),
      embed: () => Promise.resolve([0.1, 0.2]),
    }
    const args = ['memory', 'recall', '--pack', 'pack.json', '--agent', 'lead', '--query', 'sync the household']

    const found = await runCli([...args, '--goal', 'household-sync'], io)
    assert.equal(found.code, 0)
    assert.match(found.output, /nothing matched/)

    const refused = await runCli([...args, '--goal', 'Household_Sync'], io)
    assert.equal(refused.code, 2)
    assert.match(refused.output, /Refused: invalid arguments: goal /)
  })

  it('handles memory remember, seed-lessons, and missing env gracefully via CLI', async () => {
    const missingEnv = await runCli(['memory', 'recall', '--pack', 'pack.json', '--agent', 'lead', '--goal', '20261203-test'], {
      readFile: () => Promise.resolve(VALID_JSON),
      env: {},
    })
    assert.equal(missingEnv.code, 0)
    assert.match(missingEnv.output, /MEMORY UNAVAILABLE/)

    const inserted: unknown[][] = []
    const res = await runCli(['memory', 'remember', '--pack', 'pack.json', '--agent', 'lead', '--goal', '20261203-test', '--kind', 'note'], {
      readFile: () => Promise.resolve(VALID_JSON),
      readStdin: () => Promise.resolve('Remember this lesson\n'),
      env: { MINI_OPS_MEMORY_DB_URL_COORD: 'postgresql://mini_ops_coord:x@127.0.0.1:5439/mini_ops_memory' },
      openDb: () =>
        Promise.resolve({
          query: (_sql, params) => {
            inserted.push([...params])
            return Promise.resolve({ rows: [], rowCount: 1 })
          },
          close: () => Promise.resolve(),
        }),
      embed: () => Promise.resolve([0.1, 0.2]),
    })
    assert.equal(res.code, 0)
    assert.equal(res.output, 'Stored.')
    assert.equal(inserted.length, 1)
    assert.equal(inserted[0][5], 'Remember this lesson')

    const health = await runCli(['memory', 'health', '--pack', 'pack.json'], {
      readFile: () => Promise.resolve(VALID_JSON),
      env: { MINI_OPS_MEMORY_DB_URL_COORD: 'postgresql://mini_ops_coord:x@127.0.0.1:5439/mini_ops_memory' },
      openDb: () => Promise.resolve({ query: () => Promise.resolve({ rows: [], rowCount: 0 }), close: () => Promise.resolve() }),
      embed: () => Promise.resolve([0.1, 0.2, 0.3]),
    })
    assert.equal(health.code, 0)
    assert.match(health.output, /OK   coord \(mini_ops_coord\)/)
    assert.match(health.output, /OK   embedder \(dim=3\)/)
  })
})
