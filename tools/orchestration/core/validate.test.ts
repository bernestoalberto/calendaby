import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parsePack } from './validate.ts'

function validBusinessPack(): Record<string, unknown> {
  return {
    schemaVersion: 1,
    id: 'proposal-ops',
    name: 'Client Proposal & Compliance Review',
    version: '1.0.0',
    namespace: 'proposal_ops',
    description: 'Drafts, reviews, and approves client proposals with legal and finance checks.',
    coordinator: 'ops-lead',
    roles: [
      { id: 'coordinator', description: 'Tracks stages and records decisions.', loginGroup: 'coord', reads: ['brief', 'draft', 'finding', 'decision'], writes: ['brief', 'decision'], canExpireMemory: true },
      { id: 'author', description: 'Drafts proposals.', loginGroup: 'author', reads: ['brief', 'draft', 'finding', 'decision', 'note'], writes: ['draft', 'handoff', 'note'] },
      { id: 'evaluator', description: 'Reviews proposals independently.', loginGroup: 'reviewer', reads: ['brief', 'draft', 'finding', 'decision', 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
    ],
    artifacts: [
      { id: 'brief', description: 'Client goals and scope.' },
      { id: 'draft', description: 'Proposal draft.' },
      { id: 'decision', description: 'Executive approvals.', crossGoal: true },
      { id: 'finding', description: 'Review findings.' },
      { id: 'handoff', description: 'Agent-to-agent handoff.', maxLength: 2000, ttlHours: 720, addressed: true, untrustedHeadingForRoles: ['evaluator'] },
      { id: 'note', description: 'Private scratch note.', ttlHours: 24, privateToAuthor: true },
    ],
    agents: [
      { id: 'ops-lead', role: 'coordinator', description: 'Master control for proposals.', instructions: 'Coordinate stages and escalate owner gates.' },
      { id: 'drafter', role: 'author', description: 'Writes the proposal.', instructions: 'Draft proposal from brief.', mutates: true, resources: ['proposal-doc'] },
      { id: 'legal-reviewer', role: 'evaluator', description: 'Checks contract terms.', instructions: 'Review legal risk.', capabilities: ['docs.read'] },
      { id: 'finance-reviewer', role: 'evaluator', description: 'Checks pricing and margin.', instructions: 'Review margins.', capabilities: ['sheets.read'] },
    ],
    pairs: [
      { id: 'proposal-review', workers: ['drafter'], evaluators: ['legal-reviewer', 'finance-reviewer'], maxRounds: 2 },
    ],
    policies: [
      { id: 'executive-signoff', description: 'Owner must approve proposals over $25,000 before sending.', requireOwnerApproval: true },
    ],
    guardRules: [
      { label: 'tax-id', pattern: String.raw`\b\d{2}-\d{7}\b`, flags: 'g' },
    ],
    cleanup: [
      { id: 'scratch-docs', description: 'Remove temporary export drafts.', scratchPatterns: ['tmp-proposal-*.md'] },
    ],
    workflows: [
      {
        id: 'standard-proposal',
        description: 'End-to-end proposal pipeline.',
        stages: [
          { id: 'drafting', kind: 'single', agent: 'drafter' },
          { id: 'specialist-checks', kind: 'parallel', agents: ['legal-reviewer', 'finance-reviewer'], onFail: 'drafting' },
          { id: 'review-loop', kind: 'evaluate', pair: 'proposal-review', onFail: 'drafting' },
          { id: 'regional-fanout', kind: 'fanout', agent: 'legal-reviewer', items: ['US', 'EU', 'UK'] },
          { id: 'final-gate', kind: 'gate', policy: 'executive-signoff' },
        ],
      },
    ],
  }
}

describe('parsePack', () => {
  it('accepts a valid non-dev business pack', () => {
    const result = parsePack(validBusinessPack())
    assert.equal(result.ok, true)
    assert.equal(result.pack.id, 'proposal-ops')
    assert.equal(result.pack.agents.length, 4)
  })

  it('rejects self-evaluation in pairs', () => {
    const raw = validBusinessPack()
    raw.pairs = [{ id: 'bad-pair', workers: ['drafter'], evaluators: ['drafter'], maxRounds: 2 }]
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((i) => i.code === 'self_evaluation'))
  })

  it('rejects a mutating agent inside a parallel stage', () => {
    const raw = validBusinessPack()
    raw.workflows = [{ id: 'w', description: 'bad', stages: [{ id: 'p', kind: 'parallel', agents: ['drafter', 'legal-reviewer'] }] }]
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((i) => i.code === 'mutating_parallel_agent'))
  })

  it('rejects resource contention in a parallel stage', () => {
    const raw = validBusinessPack()
    const agents = raw.agents as Record<string, unknown>[]
    agents[2].resources = ['shared-port']
    agents[3].resources = ['shared-port']
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((i) => i.code === 'parallel_resource_conflict'))
  })

  it('rejects warnAtSeconds >= timeoutSeconds', () => {
    const raw = validBusinessPack()
    const agents = raw.agents as Record<string, unknown>[]
    agents[0].timeoutSeconds = 120
    agents[0].warnAtSeconds = 120
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((i) => i.code === 'invalid_timeout'))
  })

  it('rejects unknown coordinator, role, artifact, pair, policy, and onFail stage', () => {
    const raw = validBusinessPack()
    raw.coordinator = 'missing-lead'
    const roles = raw.roles as Record<string, unknown>[]
    roles[0].reads = ['nonexistent-artifact']
    const agents = raw.agents as Record<string, unknown>[]
    agents[1].role = 'ghost-role'
    raw.workflows = [
      {
        id: 'broken',
        description: 'bad refs',
        stages: [
          { id: 's1', kind: 'evaluate', pair: 'no-pair', onFail: 'no-stage' },
          { id: 's2', kind: 'gate', policy: 'no-policy' },
        ],
      },
    ]
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    const codes = new Set(result.issues.map((i) => i.code))
    assert.ok(codes.has('unknown_coordinator'))
    assert.ok(codes.has('unknown_artifact'))
    assert.ok(codes.has('unknown_role'))
    assert.ok(codes.has('unknown_pair'))
    assert.ok(codes.has('unknown_stage'))
    assert.ok(codes.has('unknown_policy'))
  })

  it('rejects conflicting artifact flags and invalid guard regex', () => {
    const raw = validBusinessPack()
    const artifacts = raw.artifacts as Record<string, unknown>[]
    artifacts.push({ id: 'weird', description: 'both flags', addressed: true, privateToAuthor: true })
    raw.guardRules = [{ label: 'broken', pattern: '[unclosed', flags: 'i' }]
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    const codes = new Set(result.issues.map((i) => i.code))
    assert.ok(codes.has('conflicting_artifact_flags'))
    assert.ok(codes.has('invalid_regex'))
  })

  it('rejects unsafe namespace and missing agent instructions', () => {
    const raw = validBusinessPack()
    raw.namespace = 'BAD-NAME; DROP TABLE'
    const agents = raw.agents as Record<string, unknown>[]
    delete agents[0].instructions
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((i) => i.code === 'schema_error' && i.path === 'namespace'))
  })

  it('rejects duplicate ids', () => {
    const raw = validBusinessPack()
    const roles = raw.roles as Record<string, unknown>[]
    roles.push({ ...roles[0] })
    const result = parsePack(raw)
    assert.equal(result.ok, false)
    assert.ok(result.issues.some((i) => i.code === 'duplicate_id'))
  })
})
