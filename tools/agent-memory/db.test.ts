import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { openDb } from './db.ts'
import type { ClientConfig, FakeCall, LoginRow } from './memory.model.ts'
import { CHECK_LOGIN_SQL, SET_AGENT_SQL } from './queries.sql.ts'

function fakeClient(over: Partial<LoginRow> = {}) {
  const row: LoginRow = { current_user: 'calendaby_author', rolsuper: false, rolbypassrls: false, ...over }
  const calls: FakeCall[] = []
  const seen: { config?: ClientConfig; ended: boolean } = { ended: false }
  const create = (config: ClientConfig) => {
    seen.config = config
    return {
      on: () => {},
      connect: async () => {},
      end: async () => {
        seen.ended = true
      },
      query: async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params })
        return { rows: sql === CHECK_LOGIN_SQL ? [row] : [], rowCount: 0 }
      },
    }
  }
  return { create, calls, seen }
}

describe('openDb', () => {
  it('sets both timeouts, turns ssl off, checks the login, names the agent, then passes queries through', async () => {
    const { create, calls, seen } = fakeClient()
    const db = await openDb('postgres://local', 'planner', create)
    await db.query('SELECT $1', [1])
    assert.deepEqual(seen.config, { connectionString: 'postgres://local', connectionTimeoutMillis: 3000, query_timeout: 5000, ssl: false })
    assert.deepEqual(calls, [
      { sql: CHECK_LOGIN_SQL, params: [] },
      { sql: SET_AGENT_SQL, params: ['planner'] },
      { sql: 'SELECT $1', params: [1] },
    ])
    assert.match(SET_AGENT_SQL, /set_config\('calendaby\.agent', \$1, false\)/)
    await db.close()
    assert.equal(seen.ended, true)
  })

  for (const [label, over, code] of [
    ['a superuser', { rolsuper: true }, 'SUPERUSER'],
    ['a login that bypasses row security', { rolbypassrls: true }, 'BYPASSRLS'],
    ['another login', { current_user: 'calendaby_master' }, 'WRONG_LOGIN'],
  ] as const) {
    it(`refuses ${label}, names no agent and closes the connection`, async () => {
      const { create, calls, seen } = fakeClient(over)
      await assert.rejects(openDb('postgres://local', 'planner', create), { code })
      assert.equal(calls.length, 1)
      assert.equal(seen.ended, true)
    })
  }
})
