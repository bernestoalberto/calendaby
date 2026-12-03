import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { loginOf } from './access.ts'
import { AgentName } from './memory.model.ts'
import * as queries from './queries.sql.ts'

const reads = [queries.RECALL_RECENT_SQL, queries.RECALL_VECTOR_SQL, queries.RECALL_TEXT_SQL]
const flat = (sql: string) => sql.replace(/\s+/g, ' ')
const sqlFile = (name: string) => flat(readFileSync(new URL(`./sql/${name}`, import.meta.url), 'utf8'))

describe('read queries', () => {
  it('lists every query that reads entries, so a new one cannot skip the filters', () => {
    const found = Object.entries(queries)
      .filter(([name, sql]) => name !== 'EXPIRE_SQL' && /\b(FROM|JOIN)\s+(public\.)?memory_entries\b/i.test(sql))
      .map(([, sql]) => sql)
    assert.deepEqual(found.sort(), [...reads].sort())
  })

  // Matched with the surrounding AND, so a filter cannot be weakened by an OR next to it.
  for (const [label, clause] of [
    ['expired rows', 'AND (expires_at IS NULL OR expires_at > now())'],
    ['other roles kinds', 'WHERE kind = ANY($1::text[]) AND'],
    ['other goals except for decisions', "AND (goal = $2 OR kind = 'decision')"],
    ['handoffs addressed elsewhere', "AND (kind <> 'handoff' OR to_agent = $3)"],
    ['notes owned by others', "AND (kind <> 'note' OR agent = $3)"],
  ]) {
    it(`filter out ${label}`, () => {
      for (const sql of reads) assert.ok(flat(sql).includes(clause), `missing ${clause} in ${flat(sql)}`)
    })
  }
})

describe('write queries', () => {
  it('expire through the database function', () => {
    assert.equal(flat(queries.EXPIRE_SQL).trim(), 'SELECT memory_expire($1)')
  })

  it('insert without RETURNING, which would apply the read policy', () => {
    assert.doesNotMatch(queries.INSERT_ENTRY_SQL, /RETURNING/i)
  })

  it('take every inserted value as a parameter', () => {
    assert.doesNotMatch(queries.INSERT_ENTRY_SQL, /'/)
    for (let n = 1; n <= 8; n++) assert.match(queries.INSERT_ENTRY_SQL, new RegExp(`\\$${n}\\b`))
  })
})

describe('setup SQL', () => {
  it('02-schema.sql stops in any other database before changing anything', () => {
    const sql = sqlFile('02-schema.sql')
    const stop = sql.indexOf("IF current_database() <> 'calendaby_memory' THEN RAISE EXCEPTION")
    assert.ok(stop > 0 && stop < sql.indexOf('CREATE '))
  })

  for (const name of ['01-database.sql', '02-schema.sql']) {
    it(`${name} sets no password and stops on the first error`, () => {
      assert.doesNotMatch(sqlFile(name), /PASSWORD\s*'/i)
      assert.ok(sqlFile(name).startsWith('\\set ON_ERROR_STOP on '))
    })
  }

  const database = sqlFile('01-database.sql')
  const schema = sqlFile('02-schema.sql')
  const logins = ['master', 'author', 'reviewer', 'tester'].map((name) => `calendaby_${name}`)
  const all = logins.join(', ')
  const quoted = (names: readonly string[]) => names.map((name) => `'${name}'`).join(', ')
  const policy = (name: string) => schema.match(new RegExp(`CREATE POLICY ${name} .*?;`))?.[0] ?? ''
  const has = (sql: string, part: string) => assert.ok(sql.includes(part), `missing ${part} in ${sql}`)

  for (const login of logins) {
    it(`creates ${login} only if missing, without privileges`, () => {
      has(database, `SELECT 'CREATE ROLE ${login} LOGIN' WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${login}') \\gexec`)
      has(database, `ALTER ROLE ${login} LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;`)
    })
  }

  it('creates the expirer without a login, and drops the single old login', () => {
    has(database, 'ALTER ROLE calendaby_expirer NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION BYPASSRLS;')
    assert.doesNotMatch(database + schema, /calendaby_agents|PASSWORD/)
  })

  it('revokes before granting', () => {
    for (const [sql, revoke, grant] of [
      [database, 'REVOKE CONNECT, TEMPORARY ON DATABASE calendaby_memory FROM PUBLIC;', `GRANT CONNECT ON DATABASE calendaby_memory TO ${all};`],
      [schema, `REVOKE ALL ON TABLE memory_entries FROM PUBLIC, ${all};`, `GRANT SELECT ON TABLE memory_entries TO ${all};`],
    ]) {
      has(sql, revoke)
      has(sql, grant)
      assert.ok(sql.indexOf(revoke) < sql.indexOf(grant))
    }
  })

  it('gives no login UPDATE or DELETE, and INSERT on named columns only', () => {
    has(schema, `GRANT INSERT (goal, task, kind, agent, to_agent, body, embedding, expires_at) ON TABLE memory_entries TO ${all};`)
    const grants = schema.match(/GRANT [^;]*;/g) ?? []
    assert.deepEqual(grants.filter((grant) => /\b(DELETE|UPDATE|ALL|TRUNCATE)\b/.test(grant)), ['GRANT SELECT, DELETE ON TABLE public.memory_entries TO calendaby_expirer;'])
  })

  it('enables row-level security, and every policy names one login', () => {
    has(schema, 'ALTER TABLE memory_entries ENABLE ROW LEVEL SECURITY;')
    const policies = schema.match(/CREATE POLICY .*?;/g) ?? []
    assert.equal(policies.length, 8)
    for (const text of policies) {
      const [, name, login] = text.match(/^CREATE POLICY (\w+) ON memory_entries FOR (?:SELECT|INSERT) TO (calendaby_\w+) /) ?? []
      assert.ok(logins.includes(login), text)
      has(schema, `DROP POLICY IF EXISTS ${name} ON memory_entries;`)
    }
  })

  it('maps every agent name to its login, as access.ts does', () => {
    has(schema, "current_setting('calendaby.agent', true)")
    has(schema, 'SECURITY INVOKER')
    for (const login of logins) has(schema, `WHEN '${login}' THEN name IN (${quoted(AgentName.options.filter((agent) => loginOf(agent) === login))})`)
    has(schema, `ADD CONSTRAINT memory_entries_to_agent_known CHECK (to_agent IN (${quoted(AgentName.options)}));`)
  })

  it('caps a handoff body at 2000 characters, dropping the check before adding it', () => {
    const drop = 'ALTER TABLE memory_entries DROP CONSTRAINT IF EXISTS memory_entries_handoff_length;'
    const add = "ALTER TABLE memory_entries ADD CONSTRAINT memory_entries_handoff_length CHECK (kind <> 'handoff' OR length(body) <= 2000);"
    has(schema, drop)
    has(schema, add)
    assert.ok(schema.indexOf(drop) < schema.indexOf(add))
  })

  it('bounds inserts by name, kind and the retention periods', () => {
    for (const [role, kinds] of [['master', ['spec', 'decision']], ['author', ['plan', 'handoff', 'note']], ['reviewer', ['finding', 'handoff', 'note']], ['tester', ['finding', 'handoff', 'note']]] as const) {
      const text = policy(`${role}_insert`)
      has(text, 'agent = memory_agent()')
      has(text, `kind IN (${quoted(kinds)})`)
      if (role === 'master') has(text, 'expires_at IS NULL')
      else has(text, "CASE kind WHEN 'note' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '24 hours' WHEN 'handoff' THEN expires_at IS NOT NULL AND expires_at <= now() + interval '720 hours' ELSE expires_at IS NULL END")
    }
    has(policy('author_insert'), "(kind <> 'plan' OR memory_agent() = 'planner')")
    has(readFileSync(new URL('./memory.ts', import.meta.url), 'utf8'), '{ note: 24, handoff: 720 }')
  })

  it('limits what each login reads', () => {
    for (const role of ['master', 'author', 'reviewer', 'tester']) {
      const kinds = role === 'tester' ? ['spec', 'plan', 'finding'] : ['spec', 'plan', 'finding', 'decision']
      has(policy(`${role}_select`), `USING ((expires_at IS NULL OR expires_at > now()) AND memory_agent() IS NOT NULL AND (kind IN (${quoted(kinds)}) OR (kind = 'handoff' AND to_agent = memory_agent()) OR (kind = 'note' AND agent = memory_agent())));`)
    }
  })

  it('expires through one definer function that only master may run', () => {
    has(schema, 'SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp')
    has(schema, "DELETE FROM public.memory_entries WHERE (kind = 'note' AND goal = $1) OR expires_at <= now() RETURNING 1")
    has(schema, 'ALTER FUNCTION public.memory_expire(text) OWNER TO calendaby_expirer;')
    has(schema, 'REVOKE ALL ON FUNCTION public.memory_expire(text) FROM PUBLIC;')
    assert.deepEqual(schema.match(/GRANT EXECUTE [^;]*;/g), ['GRANT EXECUTE ON FUNCTION public.memory_expire(text) TO calendaby_master;'])
  })
})