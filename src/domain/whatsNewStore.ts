import type { SqlDriver } from '../db/driver.js'
import { WhatsNewRowSchema, type WhatsNewDbRow, type WhatsNewItem } from './whatsNew.model.js'

export const CREATE_WHATS_NEW_SQL = `CREATE TABLE IF NOT EXISTS whats_new (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  tab TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  where_path TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
)`

export const MIGRATE_WHATS_NEW_23_SQL = [
  "ALTER TABLE whats_new ADD COLUMN target TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE whats_new ADD COLUMN where_path TEXT NOT NULL DEFAULT ''",
]

const LIST_WHATS_NEW_SQL = 'SELECT id, title, body, tab, target, where_path AS "where", sort, seen FROM whats_new ORDER BY sort, id'
const MARK_ONE_SEEN_SQL = 'UPDATE whats_new SET seen = 1 WHERE id = ?'
const MARK_ALL_SEEN_SQL = 'UPDATE whats_new SET seen = 1 WHERE seen = 0'

/** Reads feature highlights from SQLite, skipping any corrupt row. */
export async function listWhatsNew(db: SqlDriver): Promise<WhatsNewItem[]> {
  const rows = await db.query<WhatsNewDbRow>(LIST_WHATS_NEW_SQL)
  return rows.flatMap((r) => {
    const parsed = WhatsNewRowSchema.safeParse(r)
    return parsed.success ? [{ ...parsed.data, seen: parsed.data.seen === 1 }] : []
  })
}

/** Marks the given highlight ids (or all highlights when omitted) as seen. */
export async function markWhatsNewSeen(db: SqlDriver, ids?: readonly string[]): Promise<void> {
  if (!ids) {
    await db.exec(MARK_ALL_SEEN_SQL)
    return
  }
  await Promise.all(ids.map((id) => db.exec(MARK_ONE_SEEN_SQL, [id])))
}

/** Auto-opens the app tour once for a brand-new user with no logged events and unseen tour steps. */
export function shouldWelcomeWithTour({
  eventCount,
  tourDone,
  unseenCount,
  hasJoinCode,
}: {
  eventCount: number
  tourDone: string | undefined
  unseenCount: number
  hasJoinCode: boolean
}): boolean {
  return eventCount === 0 && tourDone !== 'yes' && unseenCount > 0 && !hasJoinCode
}
