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
})
