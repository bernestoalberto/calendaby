import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parsePack } from '../core/validate.ts'
import { generatePostgresSchema } from './schema-gen.ts'

describe('generatePostgresSchema', () => {
  it('generates namespace-scoped roles, RLS policies, and per-role write restrictions', () => {
    const parsed = parsePack({
      schemaVersion: 1,
      id: 'calendaby-dev',
      name: 'Calendaby Dev',
      version: '1.0.0',
      namespace: 'calendaby',
      description: 'Dev pack.',
      coordinator: 'master',
      roles: [
        { id: 'master', description: 'Master', loginGroup: 'master', reads: ['spec', 'plan', 'decision', 'finding', 'handoff'], writes: ['spec', 'decision'], canExpireMemory: true },
        { id: 'planner', description: 'Planner', loginGroup: 'author', reads: ['spec', 'plan', 'decision', 'finding', 'handoff', 'note'], writes: ['plan', 'handoff', 'note'] },
        { id: 'implementer', description: 'Implementer', loginGroup: 'author', reads: ['spec', 'plan', 'decision', 'finding', 'handoff', 'note'], writes: ['handoff', 'note'] },
        { id: 'reviewer', description: 'Reviewer', loginGroup: 'reviewer', reads: ['spec', 'plan', 'decision', 'finding', 'handoff', 'note'], writes: ['finding', 'handoff', 'note'] },
      ],
      artifacts: [
        { id: 'spec', description: 'Spec' },
        { id: 'plan', description: 'Plan' },
        { id: 'decision', description: 'Decision', crossGoal: true },
        { id: 'finding', description: 'Finding' },
        { id: 'handoff', description: 'Handoff', maxLength: 2000, ttlHours: 720, addressed: true, untrustedHeadingForRoles: ['reviewer'] },
        { id: 'note', description: 'Note', ttlHours: 24, privateToAuthor: true },
      ],
      agents: [
        { id: 'master', role: 'master', description: 'Master', instructions: 'Lead.' },
        { id: 'planner', role: 'planner', description: 'Planner', instructions: 'Plan.' },
        { id: 'implementer', role: 'implementer', description: 'Impl', instructions: 'Build.' },
        { id: 'code-reviewer', role: 'reviewer', description: 'Rev', instructions: 'Review.' },
      ],
      workflows: [{ id: 'feature', description: 'Feature', stages: [{ id: 's1', kind: 'single', agent: 'planner' }] }],
    })
    assert.equal(parsed.ok, true)

    const { databaseSql, schemaSql } = generatePostgresSchema(parsed.pack)
    assert.match(databaseSql, /CREATE DATABASE calendaby_memory/)
    assert.match(databaseSql, /CREATE ROLE calendaby_master LOGIN/)
    assert.match(databaseSql, /CREATE ROLE calendaby_author LOGIN/)
    assert.match(databaseSql, /CREATE ROLE calendaby_expirer NOLOGIN/)

    assert.match(schemaSql, /current_setting\('calendaby\.agent', true\)/)
    assert.match(schemaSql, /WHEN 'calendaby_author' THEN name IN \('planner', 'implementer'\)/)
    assert.match(schemaSql, /\(kind <> 'plan' OR memory_agent\(\) IN \('planner'\)\)/)
    assert.match(schemaSql, /CHECK \(kind <> 'handoff' OR length\(body\) <= 2000\)/)
    assert.match(schemaSql, /GRANT EXECUTE ON FUNCTION public\.memory_expire\(text\) TO calendaby_master;/)
  })
})
