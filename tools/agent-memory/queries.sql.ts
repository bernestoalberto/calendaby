// Every read shares this: $1 the role's readable kinds, $2 goal, $3 agent name.
// The kind filter is ANDed first, so it wins over "decisions from any goal".
const SELECT_VISIBLE_SQL = `
  SELECT id, goal, task, kind, agent, to_agent, body, created_at, expires_at
  FROM memory_entries
  WHERE kind = ANY($1::text[])
    AND (goal = $2 OR kind = 'decision')
    AND (kind <> 'handoff' OR to_agent = $3)
    AND (kind <> 'note' OR agent = $3)
    AND (expires_at IS NULL OR expires_at > now())`

/** $4 limit. */
export const RECALL_RECENT_SQL = `${SELECT_VISIBLE_SQL}
  ORDER BY created_at DESC, id DESC
  LIMIT $4`

/** $4 query embedding as pgvector text, $5 limit. */
export const RECALL_VECTOR_SQL = `${SELECT_VISIBLE_SQL}
    AND embedding IS NOT NULL
  ORDER BY embedding <=> $4::vector
  LIMIT $5`

/** $4 escaped ILIKE patterns, $5 true to search only rows without an embedding, $6 limit. */
export const RECALL_TEXT_SQL = `${SELECT_VISIBLE_SQL}
    AND body ILIKE ANY($4::text[])
    AND (NOT $5::boolean OR embedding IS NULL)
  ORDER BY created_at DESC, id DESC
  LIMIT $6`

/** $8 hours until expiry, or NULL to keep the row. The database clock sets both times. */
export const INSERT_ENTRY_SQL = `
  INSERT INTO memory_entries (goal, task, kind, agent, to_agent, body, embedding, expires_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7::vector, now() + make_interval(hours => $8::int))`

/** $1 goal. */
export const EXPIRE_SQL = 'SELECT memory_expire($1)'

export const CHECK_LOGIN_SQL = `
  SELECT current_user, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`

/** $1 agent name, for the session. memory_agent() ignores a name the login does not own. */
export const SET_AGENT_SQL = "SELECT set_config('calendaby.agent', $1, false)"

// health proves an insert works without keeping the row.
export const BEGIN_SQL = 'BEGIN'
export const ROLLBACK_SQL = 'ROLLBACK'
