import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'
import type { DomainPack } from '../core/pack.model.ts'
import { parsePack } from '../core/validate.ts'
import { createPostgresMemoryStore, type SqlDb } from './postgres-store.ts'

async function loadCalendabyPack(): Promise<DomainPack> {
  const path = fileURLToPath(new URL('../../../packs/calendaby-dev/pack.json', import.meta.url))
  const parsed = parsePack(JSON.parse(await readFile(path, 'utf8')))
  assert.equal(parsed.ok, true)
  return parsed.pack
}

describe('createPostgresMemoryStore', () => {
  it('inserts cross-goal lessons with pack-driven TTL and embeddings', async () => {
    const pack = await loadCalendabyPack()
    const calls: { sql: string; params: readonly unknown[] }[] = []
    const db: SqlDb = {
      query: (sql, params) => {
        calls.push({ sql, params })
        return Promise.resolve({ rows: [], rowCount: 1 })
      },
    }
    const store = createPostgresMemoryStore(pack, { db, embed: () => Promise.resolve([0.1, 0.2]) })
    const res = await store.remember({ agent: 'master', goal: '20261203-orch', kind: 'lesson', body: 'Avoid await inside loops.' })
    assert.deepEqual(res, { ok: true, embedded: true })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].params[2], 'lesson')
    assert.equal(calls[0].params[7], null)
  })

  it('recalls with pack-driven crossGoal/addressed/private filters and marks reviewer handoffs unverified', async () => {
    const pack = await loadCalendabyPack()
    const calls: { sql: string; params: readonly unknown[] }[] = []
    const db: SqlDb = {
      query: (sql, params) => {
        calls.push({ sql, params })
        return Promise.resolve({
          rows: [
            {
              id: '1',
              goal: '20261203-orch',
              task: null,
              kind: 'handoff',
              agent: 'implementer',
              to_agent: 'quality-reviewer',
              body: 'All checks pass.',
              created_at: new Date('2026-12-03T10:00:00Z'),
              expires_at: new Date('2026-12-30T10:00:00Z'),
            },
          ],
          rowCount: 1,
        })
      },
    }
    const store = createPostgresMemoryStore(pack, { db })
    const res = await store.recall({ agent: 'quality-reviewer', goal: '20261203-orch' })
    assert.equal(res.ok, true)
    if (res.ok) {
      assert.equal(res.entries.length, 1)
      assert.equal(res.entries[0].heading, 'UNVERIFIED AUTHOR CLAIMS from implementer')
    }
    // Cross-goal kinds must include both 'decision' and 'lesson'.
    assert.deepEqual(calls[0].params[3], ['decision', 'lesson'])
  })

  it('allows only roles with canExpireMemory to call memory_expire', async () => {
    const pack = await loadCalendabyPack()
    const db: SqlDb = {
      query: () => Promise.resolve({ rows: [{ memory_expire: '3' }], rowCount: 1 }),
    }
    const store = createPostgresMemoryStore(pack, { db })
    assert.equal((await store.expire({ agent: 'implementer', goal: '20261203-orch' })).ok, false)
    assert.deepEqual(await store.expire({ agent: 'master', goal: '20261203-orch' }), { ok: true, deleted: 3 })
  })
})
