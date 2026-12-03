// Pack-driven parameterized SQL queries for PostgresMemoryStore.
// $1 readable kinds, $2 goal, $3 agent name, $4 cross-goal kinds, $5 addressed kinds, $6 private kinds.
const SELECT_VISIBLE_SQL = `
  SELECT id, goal, task, kind, agent, to_agent, body, created_at, expires_at
  FROM memory_entries
  WHERE kind = ANY($1::text[])
    AND (goal = $2 OR kind = ANY($4::text[]))
    AND (NOT (kind = ANY($5::text[])) OR to_agent = $3)
    AND (NOT (kind = ANY($6::text[])) OR agent = $3)
    AND (expires_at IS NULL OR expires_at > now())`

/** $7 limit. */
export const RECALL_RECENT_SQL = `${SELECT_VISIBLE_SQL}
  ORDER BY created_at DESC, id DESC
  LIMIT $7`

/** $7 query embedding vector text, $8 limit. */
export const RECALL_VECTOR_SQL = `${SELECT_VISIBLE_SQL}
    AND embedding IS NOT NULL
  ORDER BY embedding <=> $7::vector
  LIMIT $8`

/** $7 escaped ILIKE patterns, $8 true to search only unembedded rows, $9 limit. */
export const RECALL_TEXT_SQL = `${SELECT_VISIBLE_SQL}
    AND body ILIKE ANY($7::text[])
    AND (NOT $8::boolean OR embedding IS NULL)
  ORDER BY created_at DESC, id DESC
  LIMIT $9`

/** $8 hours until expiry, or NULL to keep permanently. */
export const INSERT_ENTRY_SQL = `
  INSERT INTO memory_entries (goal, task, kind, agent, to_agent, body, embedding, expires_at)
  VALUES ($1, $2, $3, $4, $5, $6, $7::vector, now() + make_interval(hours => $8::int))`

/** $1 goal. */
export const EXPIRE_SQL = 'SELECT memory_expire($1)'

/** $1 namespace.agent setting key, $2 agent name. */
export const SET_AGENT_SQL = 'SELECT set_config($1, $2, false)'
