import type { SqlDriver } from '../db/driver.js'
import { DEFAULT_CHILD_ID, MAX_CHILDREN } from './children.js'
import { ChildProfileSchema, type ChildProfile, type NewChildInput } from './children.model.js'
import type { ChildFieldDbRow, ChildOrigin, ChildProfilePatch } from './childStore.model.js'
import { ChildFieldChangeSchema, MAX_CHILD_CHANGES, MAX_CHILD_PHOTO_CHANGES, MAX_HOUSEHOLD_CHILDREN } from './childSync.js'
import { randomId } from './randomId.js'
import { inOrder } from './inOrder.js'
import { CHILD_FIELDS, type ChildField, type ChildFieldChange, type ChildFieldRow } from './childSync.model.js'

/** The old setting that listed the extra babies; backups still carry them under it. */
export const CHILDREN_SETTING_KEY = 'children'
const ACTIVE_STATE = 'active'
const HIDDEN_STATE = 'hidden'
const LOCAL: ChildOrigin = 'local'
const REMOTE: ChildOrigin = 'remote'
const INVALID_FIELD_MESSAGE = 'Invalid value for the child'
const TOO_MANY_MESSAGE = `At most ${MAX_CHILDREN} children are supported`
const KEY_SEPARATOR = '\u0000'

export const MIGRATE_CHILDREN_34_SQL = [
  `CREATE TABLE IF NOT EXISTS child_field (
    child_id TEXT NOT NULL,
    field TEXT NOT NULL,
    value TEXT NOT NULL,
    dirty INTEGER NOT NULL DEFAULT 1,
    fill INTEGER NOT NULL DEFAULT 0,
    origin TEXT NOT NULL DEFAULT 'local',
    confirmed INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (child_id, field)
  )`,
]

const LIST_CHILD_FIELDS_SQL =
  'SELECT child_id AS childId, field, value, dirty, fill, origin, confirmed FROM child_field ORDER BY rowid'
// Upsert keeps the rowid, so a baby keeps its place in the list, and keeps the row's origin.
const SAVE_CHILD_FIELD_SQL = `INSERT INTO child_field (child_id, field, value, dirty, fill, origin) VALUES (?, ?, ?, 1, 0, '${LOCAL}')
  ON CONFLICT (child_id, field) DO UPDATE SET value = excluded.value, dirty = 1, fill = 0`
// Imports never replace a stored row, so redoing a half-finished import or restoring an older backup is safe.
const IMPORT_CHILD_FIELD_SQL = `INSERT INTO child_field (child_id, field, value, dirty, fill, origin) VALUES (?, ?, ?, 1, 1, '${LOCAL}')
  ON CONFLICT (child_id, field) DO NOTHING`
// A field still waiting to be sent is the newer one, so the server's copy does not replace its value.
const APPLY_REMOTE_CHILD_FIELD_SQL = `INSERT INTO child_field (child_id, field, value, dirty, fill, origin, confirmed)
  VALUES (?, ?, ?, 0, 0, '${REMOTE}', 1)
  ON CONFLICT (child_id, field) DO UPDATE SET
    value = CASE WHEN child_field.dirty = 0 THEN excluded.value ELSE child_field.value END, confirmed = 1`
// The server's stored value wins once it answers; an edit made while the request was in flight stays dirty.
const CONFIRM_CHILD_FIELD_SQL =
  'UPDATE child_field SET value = ?, dirty = 0, fill = 0, confirmed = 1 WHERE child_id = ? AND field = ? AND value = ?'
const DROP_REMOTE_CHILDREN_SQL = `DELETE FROM child_field WHERE child_id IN
  (SELECT child_id FROM child_field WHERE field = 'name' AND origin = '${REMOTE}')`
const OFFER_ALL_CHILD_FIELDS_SQL = 'UPDATE child_field SET dirty = 1, fill = 1, confirmed = 0'
const GET_LEGACY_CHILDREN_SQL = `SELECT value FROM settings WHERE key = '${CHILDREN_SETTING_KEY}'`

const keyOf = (childId: string, field: string) => `${childId}${KEY_SEPARATOR}${field}`

/** The value the server would store for this field, or undefined when it would refuse it. */
function checkedValue(childId: string, field: string, value: unknown): string | undefined {
  const parsed = ChildFieldChangeSchema.safeParse({ childId, field, value })
  return parsed.success ? parsed.data.value : undefined
}

function groupRows(rows: readonly ChildFieldDbRow[]): Map<string, ChildFieldDbRow[]> {
  const groups = new Map<string, ChildFieldDbRow[]>()
  for (const r of rows) groups.set(r.childId, [...(groups.get(r.childId) ?? []), r])
  return groups
}

const loadGroups = async (db: SqlDriver) => groupRows(await db.query<ChildFieldDbRow>(LIST_CHILD_FIELDS_SQL))

function toProfile(id: string, rows: readonly ChildFieldDbRow[]): ChildProfile | undefined {
  if (isHidden(rows)) return undefined
  const values = Object.fromEntries(rows.filter((r) => r.field !== 'state' && r.value !== '').map((r) => [r.field, r.value]))
  const parsed = ChildProfileSchema.safeParse({ ...values, id })
  return parsed.success ? parsed.data : undefined
}

async function activeChildren(db: SqlDriver): Promise<ChildProfile[]> {
  return [...(await loadGroups(db))].flatMap(([id, rows]) => toProfile(id, rows) ?? [])
}

/** Every visible baby, the first one built from the shared settings, so it can replace parseChildren. */
export async function listStoredChildren(db: SqlDriver, primary: ChildProfile): Promise<ChildProfile[]> {
  const others = await activeChildren(db)
  return [{ ...primary, id: DEFAULT_CHILD_ID }, ...others].slice(0, MAX_CHILDREN)
}

/** Checks every field first, so a bad value saves nothing. */
async function saveFields(db: SqlDriver, id: string, values: Record<string, string>): Promise<void> {
  const checked = Object.entries(values).map(([field, value]) => [field, checkedValue(id, field, value)] as const)
  if (checked.some(([, value]) => value === undefined)) throw new Error(INVALID_FIELD_MESSAGE)
  await inOrder(checked, ([field, value]) => db.exec(SAVE_CHILD_FIELD_SQL, [id, field, value ?? '']))
}

/** Adds a baby under a random id, so two phones adding the same name never merge into one profile. */
export async function addStoredChild(
  db: SqlDriver,
  input: NewChildInput,
  newId: () => string = randomId,
): Promise<ChildProfile> {
  if ((await activeChildren(db)).length >= MAX_HOUSEHOLD_CHILDREN) throw new Error(TOO_MANY_MESSAGE)
  const id = newId()
  const values = Object.fromEntries(
    Object.entries({ name: input.name, birth: input.birth ?? '', sex: input.sex ?? '' }).filter(([field, v]) => field === 'name' || v !== ''),
  )
  await saveFields(db, id, { ...values, state: ACTIVE_STATE })
  return ChildProfileSchema.parse({ ...values, name: input.name.trim(), id })
}

export async function updateStoredChild(db: SqlDriver, id: string, patch: ChildProfilePatch): Promise<void> {
  if (id === DEFAULT_CHILD_ID) return
  await saveFields(db, id, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)))
}

/** Hides a baby; its events and fields stay, so it can come back. */
export async function removeStoredChild(db: SqlDriver, id: string): Promise<void> {
  if (id === DEFAULT_CHILD_ID) return
  await saveFields(db, id, { state: HIDDEN_STATE })
}

/** The visible extra babies as the old `children` JSON list, so backups restore through importBackupChildren. */
export async function exportStoredChildrenJson(db: SqlDriver): Promise<string> {
  return JSON.stringify(await activeChildren(db))
}

const toChange = (r: ChildFieldDbRow, value: string): ChildFieldChange => ({
  childId: r.childId,
  field: r.field,
  value,
  ...(r.fill ? { onlyIfMissing: true } : {}),
})

const isHidden = (rows: readonly ChildFieldDbRow[]) => rows.some((r) => r.field === 'state' && r.value === HIDDEN_STATE)

/**
 * A baby's dirty fields, plus its name when the server has not stored the baby yet (a new baby needs one). A hidden
 * baby's photo waits: the server would drop it, so it would never clear.
 */
function babyChanges(rows: readonly ChildFieldDbRow[]): ChildFieldChange[] {
  const known = rows.some((r) => r.confirmed === 1)
  const hidden = isHidden(rows)
  const sent = rows.filter((r) => (r.dirty === 1 || (!known && r.field === 'name')) && !(hidden && r.field === 'photo'))
  if (sent.length === 0) return []
  return sent.flatMap((r) => {
    const value = checkedValue(r.childId, r.field, r.value)
    return value === undefined ? [] : [toChange(r, value)]
  })
}

/** The next request: whole babies only, within the server's change and photo limits. Send, confirm, then ask again. */
export async function pendingChildChanges(db: SqlDriver, skip: ReadonlySet<string> = new Set()): Promise<ChildFieldChange[]> {
  const batch: ChildFieldChange[] = []
  let photos = 0
  for (const [id, rows] of await loadGroups(db)) {
    const changes = skip.has(id) ? [] : babyChanges(rows)
    const babyPhotos = changes.filter((c) => c.field === 'photo').length
    if (changes.length === 0 || batch.length + changes.length > MAX_CHILD_CHANGES) continue
    if (photos + babyPhotos > MAX_CHILD_PHOTO_CHANGES) continue
    batch.push(...changes)
    photos += babyPhotos
  }
  return batch
}

const snapshot = (groups: Map<string, ChildFieldDbRow[]>) =>
  new Map([...groups.values()].flat().map((r) => [keyOf(r.childId, r.field), r.value]))

/** True when a stored value differs from the snapshot taken before a write. */
async function changedSince(db: SqlDriver, before: Map<string, string>): Promise<boolean> {
  const after = [...(await loadGroups(db)).values()].flat()
  return after.some((r) => before.get(keyOf(r.childId, r.field)) !== r.value)
}

/**
 * Clears only the fields the server's answer shows stored; a refused baby stays dirty and is offered again.
 * True when the server's stored value replaced a local one, so the screens read the babies again.
 */
export async function confirmChildren(db: SqlDriver, sent: readonly ChildFieldChange[], stored: readonly ChildFieldRow[]): Promise<boolean> {
  const before = snapshot(await loadGroups(db))
  const byKey = new Map(stored.map((r) => [keyOf(r.childId, r.field), r.value]))
  await inOrder(sent, (c) => {
    const value = byKey.get(keyOf(c.childId, c.field))
    return value === undefined ? Promise.resolve() : db.exec(CONFIRM_CHILD_FIELD_SQL, [value, c.childId, c.field, c.value])
  })
  return changedSince(db, before)
}

/**
 * Stores the household's rows. Invalid rows and rows for a baby with no name anywhere are ignored.
 * True when a stored value changed, so the screens read the babies again.
 */
export async function applyRemoteChildren(db: SqlDriver, rows: readonly ChildFieldRow[]): Promise<boolean> {
  const local = await loadGroups(db)
  const valid = rows.filter((r) => checkedValue(r.childId, r.field, r.value) !== undefined)
  const named = new Set([...valid.filter((r) => r.field === 'name').map((r) => r.childId), ...local.keys()])
  const kept = valid.filter((r) => named.has(r.childId))
  await inOrder(kept, (r) => db.exec(APPLY_REMOTE_CHILD_FIELD_SQL, [r.childId, r.field, r.value]))
  return changedSince(db, snapshot(local))
}

/** After a household move: babies from the old family go, this phone's own are offered to the new one onlyIfMissing. */
export async function resetChildSync(db: SqlDriver): Promise<void> {
  await db.exec(DROP_REMOTE_CHILDREN_SQL)
  await db.exec(OFFER_ALL_CHILD_FIELDS_SQL)
}

function jsonEntries(raw: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** The fields of one old-list entry the server would accept, or undefined when it has no valid id or name. */
function legacyBaby(entry: unknown): { id: string; fields: [ChildField, string][] } | undefined {
  if (typeof entry !== 'object' || entry === null) return undefined
  const record = entry as Record<string, unknown>
  const id = ChildProfileSchema.shape.id.safeParse(record.id)
  if (!id.success || id.data === DEFAULT_CHILD_ID) return undefined
  const fields = CHILD_FIELDS.filter((f) => f !== 'state' && record[f] !== '').flatMap((field) => {
    const value = checkedValue(id.data, field, record[field])
    return value === undefined ? [] : [[field, value] as [ChildField, string]]
  })
  return fields.some(([field]) => field === 'name') ? { id: id.data, fields } : undefined
}

/**
 * Copies babies from an old `children` JSON list. A stored id is imported again so a half-finished import gets its
 * missing fields (the insert never replaces a stored value); only new ids count against the active cap.
 */
async function importChildrenJson(db: SqlDriver, raw: string): Promise<void> {
  const stored = await loadGroups(db)
  let free = MAX_HOUSEHOLD_CHILDREN - [...stored].filter(([id, rows]) => toProfile(id, rows)).length
  const seen = new Set<string>()
  const babies = jsonEntries(raw)
    .flatMap((entry) => legacyBaby(entry) ?? [])
    .filter((b) => !seen.has(b.id) && seen.add(b.id))
    .filter((b) => stored.has(b.id) || free-- > 0)
  await inOrder(babies, ({ id, fields }) =>
    inOrder([...fields, ['state', ACTIVE_STATE] as const], ([field, value]) => db.exec(IMPORT_CHILD_FIELD_SQL, [id, field, value])),
  )
}

/** The v34 data step: copies the extra babies in the old `children` setting, which is left in place. */
export async function importLegacyChildren(db: SqlDriver): Promise<void> {
  const [row] = await db.query<{ value: string }>(GET_LEGACY_CHILDREN_SQL)
  if (row) await importChildrenJson(db, row.value)
}

/** A restored backup still carries babies in the old setting; they join the table without replacing newer rows. */
export async function importBackupChildren(db: SqlDriver, settings: Readonly<Record<string, string>>): Promise<void> {
  const raw = settings[CHILDREN_SETTING_KEY]
  if (raw) await importChildrenJson(db, raw)
}
