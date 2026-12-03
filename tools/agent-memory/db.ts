import pg from 'pg'
import { loginOf } from './access.ts'
import { LoginRow, type AgentName, type ClientConfig, type DbClient, type OpenDb } from './memory.model.ts'
import { CHECK_LOGIN_SQL, SET_AGENT_SQL } from './queries.sql.ts'

const refuse = (code: string) => Object.assign(new Error('login refused'), { code })

/** One connection per run. The login checks catch misconfiguration; they protect nothing. */
export async function openDb(url: string, agent: AgentName, createClient: (config: ClientConfig) => DbClient = (config) => new pg.Client(config)): Promise<OpenDb> {
  const client = createClient({ connectionString: url, connectionTimeoutMillis: 3000, query_timeout: 5000, ssl: false })
  // A dropped connection also fails the pending query; without a listener the event would crash with the raw error.
  client.on('error', () => {})
  await client.connect()
  try {
    const { rows } = await client.query(CHECK_LOGIN_SQL)
    const login = LoginRow.parse(rows[0])
    if (login.rolsuper) throw refuse('SUPERUSER')
    if (login.rolbypassrls) throw refuse('BYPASSRLS')
    if (login.current_user !== loginOf(agent)) throw refuse('WRONG_LOGIN')
    await client.query(SET_AGENT_SQL, [agent])
  } catch (error) {
    await client.end()
    throw error
  }
  return { query: (sql, params) => client.query(sql, [...params]), close: () => client.end() }
}
