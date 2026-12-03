import { Client } from 'pg'
import { z } from 'zod'
import type { SqlDb } from './postgres-store.ts'
import { SET_AGENT_SQL } from './queries.sql.ts'

const CHECK_LOGIN_SQL = 'SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user'
const CONNECT_TIMEOUT_MS = 5000
const QUERY_TIMEOUT_MS = 10_000

const LoginRowSchema = z.object({
  current_user: z.string(),
  rolsuper: z.boolean(),
  rolbypassrls: z.boolean(),
})

export type OpenPgDb = SqlDb & { close: () => Promise<void> }

/** Opens a Postgres connection for one pack namespace and agent, refusing superuser/BYPASSRLS logins. */
export async function openPostgresDb(url: string, namespace: string, agent: string, expectedLogin: string): Promise<OpenPgDb> {
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    ssl: false,
  })
  client.on('error', () => {
    // Prevent unhandled socket errors from crashing the CLI; query errors surface normally.
  })
  await client.connect()
  try {
    const check = await client.query(CHECK_LOGIN_SQL)
    const row = LoginRowSchema.parse(check.rows[0])
    if (row.rolsuper || row.rolbypassrls) {
      throw new Error(`Refusing privileged login "${row.current_user}"`)
    }
    if (row.current_user !== expectedLogin) {
      throw new Error(`Connected as "${row.current_user}", expected "${expectedLogin}"`)
    }
    await client.query(SET_AGENT_SQL, [`${namespace}.agent`, agent])
  } catch (error) {
    await client.end().catch(() => undefined)
    throw error
  }
  return {
    query: (sql, params) => client.query(sql, [...params]),
    close: () => client.end(),
  }
}
