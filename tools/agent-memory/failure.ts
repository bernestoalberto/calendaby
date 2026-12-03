import { urlVariable } from './access.ts'
import type { Login, Unavailable } from './memory.model.ts'

const LOGINS: readonly Login[] = ['calendaby_master', 'calendaby_author', 'calendaby_reviewer', 'calendaby_tester']

// Only these fixed texts leave the tool: driver errors can carry the connection string.
const REASONS = new Map<string, string>([
  ['ECONNREFUSED', 'database not reachable'],
  ['ENOTFOUND', 'database not reachable'],
  ['ETIMEDOUT', 'database not reachable'],
  ['ECONNRESET', 'database connection lost'],
  ['28P01', 'database login refused'],
  ['28000', 'database login refused'],
  ['3D000', 'memory database missing'],
  ['42P01', 'memory table missing'],
  ['42501', 'not permitted'],
  ['57014', 'database timed out'],
  ...LOGINS.map((login): [string, string] => [`NO_URL:${urlVariable(login)}`, `${urlVariable(login)} is not set`]),
  ['SUPERUSER', 'superuser login refused'],
  ['BYPASSRLS', 'login that bypasses row security refused'],
  ['WRONG_LOGIN', 'wrong database login'],
])

function codeOf(error: unknown): string {
  return error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : ''
}

export function unavailable(error: unknown, outcome = ''): Unavailable {
  const reason = REASONS.get(codeOf(error)) ?? 'database error'
  const message = `MEMORY UNAVAILABLE: ${reason}. Carry on and say so in your report. ${outcome}`.trimEnd()
  return { ok: false, unavailable: true, reason, message }
}

/** For a failed insert. Only a server rejection (an SQLSTATE) proves the row was not written. */
export function insertFailure(error: unknown): Unavailable {
  const code = codeOf(error)
  // Classes 08 (connection) and 57P (shutdown) can arrive after the commit.
  const rejected = /^[0-9A-Z]{5}$/.test(code) && !/^(08|57P)/.test(code) && !code.startsWith('E')
  return unavailable(error, rejected ? 'Nothing was stored.' : 'Storage not confirmed; recall before retrying.')
}
