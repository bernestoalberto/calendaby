import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DomainPack } from '../core/pack.model.ts'
import { parsePack } from '../core/validate.ts'
import { createMemoryPolicy } from './access.ts'
import { createInMemoryStore } from './in-memory-store.ts'

function businessPack(): DomainPack {
  const result = parsePack({
    schemaVersion: 1,
    id: 'proposal-ops',
    name: 'Proposal Ops',
    version: '1.0.0',
    namespace: 'proposal_ops',
    description: 'Proposal workflow.',
    coordinator: 'ops-lead',
    roles: [
      { id: 'coordinator', description: 'Lead', loginGroup: 'coord', reads: ['brief', 'draft', 'decision', 'finding', 'handoff'], writes: ['brief', 'decision'], canExpireMemory: true },
      { id: 'author', description: 'Author', loginGroup: 'author', reads: ['brief', 'draft', 'decision', 'finding', 'handoff', 'note'], writes: ['draft', 'handoff', 'note'] },
      { id: 'evaluator', description: 'Reviewer', loginGroup: 'reviewer', reads: ['brief', 'draft', 'decision', 'finding', 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
      { id: 'verifier', description: 'Checker', loginGroup: 'verifier', reads: ['brief', 'draft', 'finding', 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
    ],
    artifacts: [
      { id: 'brief', description: 'Brief' },
      { id: 'draft', description: 'Draft' },
      { id: 'decision', description: 'Decision', crossGoal: true },
      { id: 'finding', description: 'Finding' },
      { id: 'handoff', description: 'Handoff', maxLength: 2000, ttlHours: 720, addressed: true, untrustedHeadingForRoles: ['evaluator'] },
      { id: 'note', description: 'Private note', ttlHours: 24, privateToAuthor: true },
    ],
    agents: [
      { id: 'ops-lead', role: 'coordinator', description: 'Coordinator', instructions: 'Coordinate.' },
      { id: 'drafter', role: 'author', description: 'Drafter', instructions: 'Draft.' },
      { id: 'legal-reviewer', role: 'evaluator', description: 'Legal', instructions: 'Review.' },
      { id: 'fact-checker', role: 'verifier', description: 'Checker', instructions: 'Verify.' },
    ],
    guardRules: [{ label: 'a tax ID', pattern: String.raw`\b\d{2}-\d{7}\b`, flags: 'g' }],
    workflows: [{ id: 'main', description: 'Main', stages: [{ id: 's1', kind: 'single', agent: 'drafter' }] }],
  })
  assert.equal(result.ok, true)
  return result.pack
}

describe('memory policy and InMemoryStore', () => {
  it('derives logins and env vars from namespace and loginGroup', () => {
    const policy = createMemoryPolicy(businessPack())
    assert.equal(policy.loginOf('ops-lead'), 'proposal_ops_coord')
    assert.equal(policy.loginOf('legal-reviewer'), 'proposal_ops_reviewer')
    assert.equal(policy.urlVariable('coord'), 'PROPOSAL_OPS_MEMORY_DB_URL_COORD')
  })

  it('enforces write permissions, secret guards, and custom pack guard rules', async () => {
    const store = createInMemoryStore(businessPack())
    const denied = await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'decision', body: 'Approved.' })
    assert.equal(denied.ok, false)

    const secret = await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'draft', body: 'Key sk-1234567890123456789012345' })
    assert.equal(secret.ok, false)

    const taxId = await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'draft', body: 'Client EIN 12-3456789' })
    assert.equal(taxId.ok, false)
    if (!taxId.ok) assert.match(taxId.reason, /a tax ID/)
  })

  it('isolates addressed handoffs, private notes, cross-goal decisions, and untrusted headings', async () => {
    const store = createInMemoryStore(businessPack())
    assert.equal((await store.remember({ agent: 'ops-lead', goal: '20261201-old', kind: 'decision', body: 'Margin floor is 30%.' })).ok, true)
    assert.equal((await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'handoff', to: 'legal-reviewer', body: 'Ready for clause check.' })).ok, true)
    assert.equal((await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'note', body: 'Check appendix B.' })).ok, true)

    const legal = await store.recall({ agent: 'legal-reviewer', goal: '20261203-acme' })
    assert.equal(legal.ok, true)
    if (legal.ok) {
      assert.equal(legal.entries.length, 2)
      const handoff = legal.entries.find((e) => e.entry.kind === 'handoff')
      assert.equal(handoff?.heading, 'UNVERIFIED AUTHOR CLAIMS from drafter')
      assert.equal(legal.entries.some((e) => e.entry.kind === 'decision'), true)
      assert.equal(legal.entries.some((e) => e.entry.kind === 'note'), false)
    }

    // Verifier cannot see cross-goal decisions or handoffs addressed to legal-reviewer.
    const checker = await store.recall({ agent: 'fact-checker', goal: '20261203-acme' })
    assert.equal(checker.ok, true)
    if (checker.ok) assert.equal(checker.entries.length, 0)
  })

  it('expires private notes and elapsed TTL rows only for authorized roles', async () => {
    let currentTime = new Date('2026-12-03T10:00:00Z')
    const store = createInMemoryStore(businessPack(), { now: () => currentTime })
    await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'note', body: 'Temp scratch.' })
    await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'draft', body: 'Main proposal.' })

    const refused = await store.expire({ agent: 'drafter', goal: '20261203-acme' })
    assert.equal(refused.ok, false)

    const expired = await store.expire({ agent: 'ops-lead', goal: '20261203-acme' })
    assert.equal(expired.ok, true)
    if (expired.ok) assert.equal(expired.deleted, 1)

    // Advance past 24h note TTL on a new note without calling expire.
    await store.remember({ agent: 'drafter', goal: '20261203-acme', kind: 'note', body: 'Will auto-expire.' })
    currentTime = new Date('2026-12-05T10:00:00Z')
    const after = await store.recall({ agent: 'drafter', goal: '20261203-acme' })
    assert.equal(after.ok, true)
    if (after.ok) assert.deepEqual(after.entries.map((e) => e.entry.kind), ['draft'])
  })
})

describe('memory goal ids', () => {
  it('accepts a goal id without a date prefix, and keeps the dated form', async () => {
    const store = createInMemoryStore(businessPack())
    for (const goal of ['household-sync', '20261203-acme']) {
      assert.equal((await store.remember({ agent: 'drafter', goal, kind: 'draft', body: 'Plan.' })).ok, true)
      const recalled = await store.recall({ agent: 'drafter', goal })
      assert.equal(recalled.ok && recalled.entries.length, 1)
    }
  })

  it('names the bad argument when it refuses a request', async () => {
    const store = createInMemoryStore(businessPack())
    for (const goal of ['Household Sync', '-sync', 'sync-', '', 'a'.repeat(65)]) {
      const refused = await store.recall({ agent: 'drafter', goal })
      assert.equal(refused.ok, false)
      if (!refused.ok) assert.match(refused.reason, /^invalid arguments: goal /)
    }
  })
})
