import type { SqlDriver } from '../db/driver.js'

export const CREATE_NOTE_PHOTO_SQL = `CREATE TABLE IF NOT EXISTS note_photo (
  id TEXT PRIMARY KEY,
  photo TEXT NOT NULL,
  uploaded INTEGER NOT NULL DEFAULT 0
)`
const SAVE_SQL = 'INSERT OR REPLACE INTO note_photo (id, photo, uploaded) VALUES (?, ?, 0)'
const CACHE_SQL = 'INSERT OR IGNORE INTO note_photo (id, photo, uploaded) VALUES (?, ?, 1)'
const GET_SQL = 'SELECT photo FROM note_photo WHERE id = ?'
const PENDING_SQL = 'SELECT id FROM note_photo WHERE uploaded = 0 ORDER BY rowid'
const MARK_SQL = 'UPDATE note_photo SET uploaded = 1 WHERE id = ?'
const HAVE_SQL = 'SELECT id FROM note_photo'

/** A photo taken on this phone: kept here, and queued for the household until the server has it. */
export async function saveNotePhoto(db: SqlDriver, id: string, photo: string): Promise<void> {
  await db.exec(SAVE_SQL, [id, photo])
}

/** A photo fetched from the household: kept for showing, never uploaded again. */
export async function cacheNotePhoto(db: SqlDriver, id: string, photo: string): Promise<void> {
  await db.exec(CACHE_SQL, [id, photo])
}

export async function getNotePhoto(db: SqlDriver, id: string): Promise<string | undefined> {
  const [row] = await db.query<{ photo: string }>(GET_SQL, [id])
  return row?.photo
}

/** Ids of photos the household does not have yet; the pictures themselves are read one by one when they are sent. */
export async function pendingNotePhotoIds(db: SqlDriver): Promise<string[]> {
  return (await db.query<{ id: string }>(PENDING_SQL)).map((r) => r.id)
}

export async function markNotePhotoUploaded(db: SqlDriver, id: string): Promise<void> {
  await db.exec(MARK_SQL, [id])
}

/** Which of these ids this phone has no picture for. */
export async function missingNotePhotoIds(db: SqlDriver, ids: readonly string[]): Promise<string[]> {
  const have = new Set((await db.query<{ id: string }>(HAVE_SQL)).map((r) => r.id))
  return ids.filter((id) => !have.has(id))
}
