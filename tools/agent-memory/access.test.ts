import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { canRead, canWrite, readableKinds, roleOf } from './access.ts'
import { AgentName, type AccessExpectation, type Kind } from './memory.model.ts'

const shared: Kind[] = ['spec', 'plan', 'decision', 'finding']
const reviewers: AgentName[] = ['plan-reviewer', 'code-reviewer', 'check-auditor', 'test-auditor', 'standards-reviewer']
const testers: AgentName[] = ['lint-checker', 'type-checker', 'fallow-checker', 'unit-tester', 'e2e-tester', 'regression-tester', 'browser-tester']

// One row per line of the plan's Access table.
const matrix: AccessExpectation[] = [
  { agents: ['master'], reads: [...shared, 'handoff'], writes: ['spec', 'decision'] },
  { agents: ['planner'], reads: [...shared, 'handoff', 'note'], writes: ['plan', 'handoff', 'note'] },
  { agents: ['implementer', 'simplifier', 'dead-code-remover'], reads: [...shared, 'handoff', 'note'], writes: ['handoff', 'note'] },
  { agents: reviewers, reads: [...shared, 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
  { agents: testers, reads: ['spec', 'plan', 'finding', 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
]

describe('access matrix', () => {
  it('covers every agent', () => {
    assert.deepEqual(matrix.flatMap((row) => row.agents).sort(), [...AgentName.options].sort())
  })

  for (const { agents, reads, writes } of matrix) {
    for (const agent of agents) {
      it(`limits what ${agent} reads and writes`, () => {
        assert.deepEqual([...readableKinds(agent)].sort(), [...reads].sort())
        const kinds: Kind[] = ['spec', 'plan', 'decision', 'finding', 'handoff', 'note']
        assert.deepEqual(kinds.filter((kind) => canWrite(agent, kind)).sort(), [...writes].sort())
      })
    }
  }

  it('refuses an unknown agent', () => {
    assert.throws(() => roleOf('intruder'))
    assert.throws(() => roleOf('toString'))
  })

  it('lets only master record decisions', () => {
    assert.deepEqual(AgentName.options.filter((agent) => canWrite(agent, 'decision')), ['master'])
  })
})

describe('entry visibility', () => {
  it('shows a note only to the name that wrote it', () => {
    const note = { kind: 'note', agent: 'planner', to_agent: null } as const
    assert.deepEqual(AgentName.options.filter((agent) => canRead(agent, note)), ['planner'])
  })

  it('shows a handoff only to its addressee', () => {
    const handoff = { kind: 'handoff', agent: 'implementer', to_agent: 'code-reviewer' } as const
    assert.deepEqual(AgentName.options.filter((agent) => canRead(agent, handoff)), ['code-reviewer'])
  })

  it('hides decisions from testers', () => {
    const decision = { kind: 'decision', agent: 'master', to_agent: null } as const
    assert.equal(canRead('unit-tester', decision), false)
    assert.equal(canRead('planner', decision), true)
  })
})
