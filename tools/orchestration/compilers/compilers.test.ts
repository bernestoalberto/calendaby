import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { DomainPack } from '../core/pack.model.ts'
import { parsePack } from '../core/validate.ts'
import { checkDrift, compilePack } from './index.ts'

function sampleBusinessPack(): DomainPack {
  const parsed = parsePack({
    schemaVersion: 1,
    id: 'proposal-ops',
    name: 'Client Proposal Review',
    version: '1.0.0',
    namespace: 'proposal_ops',
    description: 'Drafts and reviews commercial proposals.',
    coordinator: 'ops-lead',
    roles: [
      { id: 'coordinator', description: 'Lead', loginGroup: 'coord', reads: ['brief', 'draft', 'decision'], writes: ['brief', 'decision'], canExpireMemory: true },
      { id: 'author', description: 'Author', loginGroup: 'author', reads: ['brief', 'draft', 'decision', 'note'], writes: ['draft', 'note'] },
      { id: 'evaluator', description: 'Reviewer', loginGroup: 'reviewer', reads: ['brief', 'draft', 'decision', 'finding'], writes: ['finding'] },
    ],
    artifacts: [
      { id: 'brief', description: 'Brief' },
      { id: 'draft', description: 'Draft' },
      { id: 'decision', description: 'Decision', crossGoal: true },
      { id: 'finding', description: 'Finding' },
      { id: 'note', description: 'Note', ttlHours: 24, privateToAuthor: true },
    ],
    agents: [
      { id: 'ops-lead', role: 'coordinator', description: 'Coordinator', instructions: 'Coordinate stages.' },
      { id: 'drafter', role: 'author', description: 'Drafts proposals.', instructions: 'Write clear proposals.', capabilities: ['files.read', 'files.write'], mutates: true, modelTier: 'reasoning' },
      { id: 'legal-reviewer', role: 'evaluator', description: 'Checks terms.', instructions: 'Review legal clauses.', capabilities: ['files.read', 'web.search'], modelTier: 'fast' },
    ],
    pairs: [{ id: 'legal-loop', workers: ['drafter'], evaluators: ['legal-reviewer'], maxRounds: 2 }],
    policies: [{ id: 'exec-gate', description: 'Approve deals over $25k.', requireOwnerApproval: true }],
    cleanup: [{ id: 'tmp-docs', description: 'Delete temp drafts.', scratchPatterns: ['tmp-*.md'] }],
    workflows: [
      {
        id: 'proposal',
        description: 'Proposal workflow.',
        stages: [
          { id: 'drafting', kind: 'single', agent: 'drafter' },
          { id: 'review', kind: 'evaluate', pair: 'legal-loop', onFail: 'drafting' },
          { id: 'signoff', kind: 'gate', policy: 'exec-gate' },
        ],
      },
    ],
  })
  assert.equal(parsed.ok, true)
  return parsed.pack
}

describe('harness compilers', () => {
  it('compiles the same pack to claude-code, antigravity, and generic-markdown', () => {
    const pack = sampleBusinessPack()

    const claude = compilePack(pack, 'claude-code')
    assert.deepEqual(
      claude.files.map((f) => f.path),
      ['.claude/skills/orchestrate/SKILL.md', '.claude/agents/drafter.md', '.claude/agents/legal-reviewer.md'],
    )
    assert.match(claude.files[0].content, /TaskStop/)
    assert.match(claude.files[1].content, /tools: Read, Grep, Glob, Edit, Write/)
    assert.match(claude.files[1].content, /model: opus/)
    assert.match(claude.files[2].content, /model: haiku/)

    const agy = compilePack(pack, 'antigravity')
    assert.deepEqual(
      agy.files.map((f) => f.path),
      ['.agents/skills/orchestrate/SKILL.md', '.agents/agents/drafter.md', '.agents/agents/legal-reviewer.md'],
    )
    assert.match(agy.files[0].content, /invoke_subagent/)
    assert.match(agy.files[1].content, /tools: read_file, run_command, write_file, edit_file/)
    assert.match(agy.files[1].content, /model: pro/)
    assert.match(agy.files[2].content, /model: flash/)

    const generic = compilePack(pack, 'generic-markdown')
    assert.deepEqual(
      generic.files.map((f) => f.path),
      ['ORCHESTRATION.md', 'agents/drafter.md', 'agents/legal-reviewer.md'],
    )
    assert.match(generic.files[0].content, /Client Proposal Review/)
    assert.doesNotMatch(generic.files[0].content, /TaskStop|invoke_subagent/)
    assert.match(generic.files[1].content, /`files\.read`, `files\.write`/)
  })

  it('detects clean, missing, and changed files in checkDrift', async () => {
    const compiled = compilePack(sampleBusinessPack(), 'generic-markdown')
    const disk = new Map(compiled.files.map((f) => [f.path, f.content.replaceAll('\n', '\r\n')]))

    const clean = await checkDrift(compiled, (p) => Promise.resolve(disk.get(p)))
    assert.equal(clean.ok, true)
    assert.equal(clean.drifted.length, 0)

    disk.delete('agents/legal-reviewer.md')
    disk.set('ORCHESTRATION.md', 'edited by hand')
    const dirty = await checkDrift(compiled, (p) => Promise.resolve(disk.get(p)))
    assert.equal(dirty.ok, false)
    assert.deepEqual(dirty.drifted, [
      { path: 'ORCHESTRATION.md', status: 'changed' },
      { path: 'agents/legal-reviewer.md', status: 'missing' },
    ])
  })

  it('validates and compiles packs/calendaby-dev/pack.json across all three harnesses', async () => {
    const path = fileURLToPath(new URL('../../../packs/calendaby-dev/pack.json', import.meta.url))
    const parsed = parsePack(JSON.parse(await readFile(path, 'utf8')))
    assert.equal(parsed.ok, true)

    for (const target of ['claude-code', 'antigravity', 'generic-markdown'] as const) {
      const compiled = compilePack(parsed.pack, target)
      assert.equal(compiled.files.length, parsed.pack.agents.length)
      assert.equal(compiled.files.some((f) => f.path.endsWith('quality-reviewer.md')), true)
      assert.equal(compiled.files.some((f) => f.path.endsWith('hardcoded-data-migrator.md')), true)
    }
  })
})
