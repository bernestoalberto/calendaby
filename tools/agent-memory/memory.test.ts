import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { expire, recall, remember } from './memory.ts'
import type { Db, Embed, FakeCall } from './memory.model.ts'
import { EXPIRE_SQL, INSERT_ENTRY_SQL, RECALL_RECENT_SQL, RECALL_TEXT_SQL, RECALL_VECTOR_SQL } from './queries.sql.ts'

function fakeDb(rowsFor: (sql: string) => unknown[] = () => [{ id: '1' }]) {
  const calls: FakeCall[] = []
  const db: Db = {
    query: async (sql, params) => {
      calls.push({ sql, params })
      const rows = rowsFor(sql)
      return { rows, rowCount: rows.length }
    },
  }
  return { db, calls }
}

const up: Embed = async () => [0.5, 1]
const down: Embed = async () => {
  throw new Error('offline')
}
const note = { agent: 'planner', goal: '20261202-memory', kind: 'note', body: 'text' }
const ask = { agent: 'code-reviewer', goal: '20261202-memory' }
const row = (id: string, over: object = {}) => ({
  id, goal: '20261202-memory', task: null, kind: 'finding', agent: 'implementer', to_agent: null,
  body: 'b', created_at: new Date(0), expires_at: null, ...over,
})

describe('remember', () => {
  it('stamps the agent and stores the embedding', async () => {
    const { db, calls } = fakeDb()
    assert.deepEqual(await remember(note, { db, embed: up }), { ok: true, embedded: true })
    assert.deepEqual(calls, [{ sql: INSERT_ENTRY_SQL, params: ['20261202-memory', null, 'note', 'planner', null, 'text', '[0.5,1]', 24] }])
  })

  for (const [agent, kind, hours] of [['planner', 'handoff', 720], ['planner', 'plan', null], ['master', 'spec', null], ['master', 'decision', null], ['code-reviewer', 'finding', null]] as const) {
    it(`expires a ${kind} after ${hours ?? 'no'} hours`, async () => {
      const { db, calls } = fakeDb()
      await remember({ ...note, agent, kind, to: kind === 'handoff' ? 'master' : undefined }, { db, embed: up })
      assert.equal(calls[0].params[7], hours)
    })
  }

  it('stores a NULL embedding when the embedder fails', async () => {
    const { db, calls } = fakeDb()
    assert.deepEqual(await remember(note, { db, embed: down }), { ok: true, embedded: false })
    assert.equal(calls[0].params[6], null)
  })

  const key = 'sk-' + 'a1'.repeat(12)
  for (const [label, input] of [
    ['bad input', { ...note, agent: 'intruder' }],
    ['a forbidden kind', { ...note, kind: 'decision' }],
    ['a secret body', { ...note, body: key }],
    ['a secret goal', { ...note, goal: `20261202-${key}` }],
    ['a secret task', { ...note, task: key }],
  ] as const) {
    it(`refuses ${label} without echo, embedding or insert`, async () => {
      const { db, calls } = fakeDb()
      const result = await remember(input, { db, embed: () => assert.fail('embedded') })
      assert.equal(result.ok, false)
      assert.ok(!JSON.stringify(result).includes(key))
      assert.equal(calls.length, 0)
    })
  }
})

describe('recall', () => {
  it('reads newest first without a query, scoped by role kinds, goal and name', async () => {
    const { db, calls } = fakeDb(() => [])
    const result = await recall({ ...ask, agent: 'unit-tester' }, { db, embed: () => assert.fail('embedded') })
    assert.deepEqual(calls, [{ sql: RECALL_RECENT_SQL, params: [['spec', 'plan', 'finding', 'handoff', 'note'], '20261202-memory', 'unit-tester', 5] }])
    assert.deepEqual(result, { ok: true, entries: [], notices: ['nothing matched'] })
  })

  it('drops rows the caller may not read, even if the database returns them', async () => {
    const { db } = fakeDb(() => [
      row('1', { kind: 'decision', agent: 'master' }),
      row('2', { kind: 'handoff', to_agent: 'planner' }),
      row('3', { kind: 'note' }),
      row('4'),
    ])
    const result = await recall({ ...ask, agent: 'unit-tester' }, { db, embed: up })
    assert.ok(result.ok)
    assert.deepEqual(result.entries.map(({ entry }) => entry.id), ['4'])
  })

  it('labels a handoff to a reviewer as unverified, and shows author and kind otherwise', async () => {
    const { db } = fakeDb(() => [row('1', { kind: 'handoff', to_agent: 'code-reviewer' }), row('2')])
    const result = await recall(ask, { db, embed: up })
    assert.ok(result.ok)
    assert.deepEqual(result.entries.map(({ heading }) => heading), ['UNVERIFIED AUTHOR CLAIMS from implementer', 'finding from implementer'])
  })

  it('reserves up to 3 slots for rows without an embedding', async () => {
    const { db, calls } = fakeDb((sql) => (sql === RECALL_VECTOR_SQL ? ['1', '2', '3', '4', '5'] : ['6', '7', '8']).map((id) => row(id)))
    const result = await recall({ ...ask, query: 'Sleep' }, { db, embed: up })
    assert.ok(result.ok)
    assert.deepEqual(result.entries.map(({ entry }) => entry.id), ['1', '2', '6', '7', '8'])
    assert.deepEqual(calls.map(({ params }) => params.slice(3)), [['[0.5,1]', 5], [['%sleep%'], true, 3]])
  })

  it('searches all rows by escaped words when the embedder is down, and says so', async () => {
    const { db, calls } = fakeDb(() => [])
    const result = await recall({ ...ask, query: 'Is 50%_a\\b SLEEP? one two six ten red fox owl elk' }, { db, embed: down })
    assert.equal(calls[0].sql, RECALL_TEXT_SQL)
    assert.deepEqual(calls[0].params.slice(3), [['%50\\%\\_a\\\\b%', '%sleep%', '%one%', '%two%', '%six%', '%ten%', '%red%', '%fox%'], false, 5])
    assert.deepEqual(result, { ok: true, entries: [], notices: ['embedder unavailable: text search only', 'nothing matched'] })
  })

  it('returns newest first when the embedder is down and no word is usable', async () => {
    const { db, calls } = fakeDb(() => [])
    await recall({ ...ask, query: 'a of ?!' }, { db, embed: down })
    assert.equal(calls[0].sql, RECALL_RECENT_SQL)
  })

  it('refuses bad input without a query', async () => {
    const { db, calls } = fakeDb()
    assert.equal((await recall({ ...ask, limit: 9 }, { db, embed: up })).ok, false)
    assert.equal(calls.length, 0)
  })
})

describe('recall with no usable words', () => {
  it('returns newest first, including rows without an embedding, when the embedder is up', async () => {
    const { db, calls } = fakeDb(() => [row('1')])
    const result = await recall({ ...ask, query: 'a of ?!' }, { db, embed: () => assert.fail('embedded') })
    assert.deepEqual(calls.map(({ sql }) => sql), [RECALL_RECENT_SQL])
    assert.ok(result.ok)
    assert.equal(result.entries.length, 1)
  })
})

const goal = '20261202-memory'
const secretText = 'postgres://u:hunter2@host/db'
const failing = (code?: string): Db => ({
  query: async () => {
    throw Object.assign(new Error(secretText), { code })
  },
})

describe('expire', () => {
  it('deletes by goal for master and reports the count', async () => {
    const { db, calls } = fakeDb(() => [{ memory_expire: '2' }])
    assert.deepEqual(await expire({ agent: 'master', goal }, { db }), { ok: true, deleted: 2 })
    assert.deepEqual(calls, [{ sql: EXPIRE_SQL, params: [goal] }])
  })

  it('refuses every other agent without a query', async () => {
    const { db, calls } = fakeDb()
    assert.equal((await expire({ agent: 'planner', goal }, { db })).ok, false)
    assert.equal(calls.length, 0)
  })
})

describe('database failures', () => {
  for (const [code, said] of [['42501', 'Nothing was stored.'], ['23514', 'Nothing was stored.'], ['ECONNRESET', 'Storage not confirmed; recall before retrying.'], ['57P01', 'Storage not confirmed; recall before retrying.'], [undefined, 'Storage not confirmed; recall before retrying.']] as const) {
    it(`says "${said}" for ${code ?? 'a timeout'} on insert, without the raw error`, async () => {
      const result = await remember(note, { db: failing(code), embed: up })
      assert.ok(!result.ok && 'message' in result)
      assert.match(result.message, /^MEMORY UNAVAILABLE: .+\. Carry on and say so in your report\. /)
      assert.ok(result.message.endsWith(said))
      assert.ok(!JSON.stringify(result).includes('hunter2'))
    })
  }

  it('maps recall and expire failures to fixed reasons', async () => {
    const results = [await recall(ask, { db: failing('42P01'), embed: up }), await expire({ agent: 'master', goal }, { db: failing('toString') })]
    assert.deepEqual(results.map((result) => !result.ok && result.reason), ['memory table missing', 'database error'])
    assert.ok(!JSON.stringify(results).includes('hunter2'))
  })
})

describe('recall limits and bad rows', () => {
  it('skips a row that fails to parse and says so', async () => {
    const { db } = fakeDb(() => [row('1', { agent: 'retired-agent' }), row('2')])
    const result = await recall(ask, { db, embed: up })
    assert.ok(result.ok)
    assert.deepEqual(result.entries.map(({ entry }) => entry.id), ['2'])
    assert.deepEqual(result.notices, ['skipped unreadable entries: 1'])
  })

  for (const [limit, nearest, expected] of [
    [3, ['1', '2', '3'], ['1', '6', '7']],
    [2, ['1', '2'], ['1', '6']],
    [1, ['1'], ['1']],
    [1, [], ['6']],
  ] as const) {
    it(`at limit ${limit} with ${nearest.length} vector hits returns ${expected.join(',')}`, async () => {
      // The stand-in honours the SQL limit, which is the last parameter.
      const db: Db = {
        query: async (sql, params) => {
          const ids = sql === RECALL_VECTOR_SQL ? nearest : ['6', '7', '8']
          const rows = ids.slice(0, Number(params.at(-1))).map((id) => row(id))
          return { rows, rowCount: rows.length }
        },
      }
      const result = await recall({ ...ask, limit, query: 'sleep' }, { db, embed: up })
      assert.ok(result.ok)
      assert.deepEqual(result.entries.map(({ entry }) => entry.id), expected)
    })
  }
})
