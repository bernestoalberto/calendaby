// Owner only: prints the messages parents sent from Profile > Help improve Calendaby, newest first.
// Reads the same Turso database as sharing (TURSO_DATABASE_URL / TURSO_AUTH_TOKEN, e.g. from .env.local).
// Usage: npm run feedback [-- 50]   (how many to show; default 20)
import { createClient } from '@libsql/client'

const DEFAULT_LIMIT = 20
// Standalone on purpose (no TypeScript import); keep in step with LIST_FEEDBACK_SQL in backend/household.ts.
const LIST_FEEDBACK_SQL = 'SELECT id, user_id, title, body, created_at FROM feedback ORDER BY created_at DESC LIMIT ?'

// Feedback is untrusted: drop control characters (ANSI/OSC escapes) and format characters (bidi overrides such as U+202E)
// except newline and tab before printing.
const plain = (v) => String(v).replaceAll(/(?![\n\t])[\p{Cc}\p{Cf}]/gu, '')

const url = process.env.TURSO_DATABASE_URL
if (!url) {
  console.error('Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) in .env.local first.')
  process.exit(1)
}
// SQLite treats a negative LIMIT as unlimited, so only a positive whole number is taken.
const asked = Math.floor(Number(process.argv[2]))
const limit = asked > 0 ? asked : DEFAULT_LIMIT
const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })
try {
  const { rows } = await db.execute({ sql: LIST_FEEDBACK_SQL, args: [limit] })
  if (rows.length === 0) console.log('No feedback yet.')
  for (const r of rows) {
    console.log(`\n${new Date(Number(r.created_at)).toLocaleString()}  user ${plain(r.user_id)}\n${plain(r.title)}\n${plain(r.body)}`)
  }
} catch (err) {
  console.error('Could not read feedback:', err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  db.close()
}
