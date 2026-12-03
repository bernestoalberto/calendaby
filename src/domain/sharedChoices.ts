import type { SqlDriver } from '../db/driver'
import { DEFAULT_LISTS, DEFAULT_SETTINGS } from './options'
import { SHARED_LIST_IDS } from './sharedSettings'

/** Local marker: this phone has already offered its existing choices to the household. */
const CHOICES_OFFERED_KEY = 'sharedChoicesOffered'
const DONE = '1'
const AUTO_ON = 'on'
const AUTO_OFF = 'off'

const GET_SETTING_SQL = 'SELECT value FROM settings WHERE key = ?'
const LIST_ROWS_SQL = 'SELECT value FROM option_list WHERE list = ? ORDER BY sort, value'
// Fill-only offer; a key already tracked (edited or synced) keeps its own state.
const OFFER_SQL = 'INSERT OR IGNORE INTO shared_setting (key, version, synced, fill) VALUES (?, 1, 0, 1)'
const MARK_DONE_SQL = 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'

async function setting(db: SqlDriver, key: string): Promise<string | undefined> {
  const [row] = await db.query<{ value: string }>(GET_SETTING_SQL, [key])
  return row?.value
}

async function customizedLists(db: SqlDriver): Promise<string[]> {
  const results = await Promise.all(
    SHARED_LIST_IDS.map(async (id) => {
      const rows = await db.query<{ value: string }>(LIST_ROWS_SQL, [id])
      return JSON.stringify(rows.map((r) => r.value)) !== JSON.stringify(DEFAULT_LISTS[id]) ? `list.${id}` : undefined
    }),
  )
  return results.filter((k): k is string => k !== undefined)
}

/** The scalar keys whose value a parent really chose; untouched defaults are never offered. */
async function customizedScalars(db: SqlDriver): Promise<string[]> {
  const unit = await setting(db, 'unit')
  const hours = (await setting(db, 'sleepGoalHours')) ?? DEFAULT_SETTINGS.sleepGoalHours
  const auto = await setting(db, 'sleepGoalAuto')
  const hoursChanged = hours !== DEFAULT_SETTINGS.sleepGoalHours
  const derivedAuto = hoursChanged ? AUTO_OFF : AUTO_ON
  return [
    ...(unit !== undefined && unit !== DEFAULT_SETTINGS.unit ? ['unit'] : []),
    ...(hoursChanged ? ['sleepGoalHours'] : []),
    ...(auto !== undefined && (hoursChanged || auto !== derivedAuto) ? ['sleepGoalAuto'] : []),
  ]
}

/**
 * Once per phone, offers the household the choices made before they were shared. Skipped on a fresh database.
 * The marker is written last, so a crash midway offers again, and INSERT OR IGNORE makes that harmless.
 */
export async function offerExistingChoices(db: SqlDriver, fresh: boolean): Promise<void> {
  if ((await setting(db, CHOICES_OFFERED_KEY)) === DONE) return
  if (!fresh) {
    const keys = [...(await customizedScalars(db)), ...(await customizedLists(db))]
    await Promise.all(keys.map((key) => db.exec(OFFER_SQL, [key])))
  }
  await db.exec(MARK_DONE_SQL, [CHOICES_OFFERED_KEY, DONE])
}
