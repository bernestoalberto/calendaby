import type { SqlDriver } from '../db/driver.js'
import { activityId } from './activities.js'
import type { MeasureTypeOption, NewTrackerInput, TrackerColor, TrackerDbRow, TrackerDef, TrackerIcon } from './trackerStore.model.js'
import { TrackerFieldChange } from './trackerSync.js'
import {
  ALERT_HAPTICS,
  ALERT_VIBRATIONS,
  MEASURE_TYPES,
  TRACKER_FIELDS,
  TRACKER_STATES,
  type AlertHaptic,
  type AlertVibration,
  MEASURE,
  type MeasureType,
  type TrackerField,
  type TrackerFieldRow,
  type TrackerState,
} from './trackerSync.model.js'

export const MIGRATE_TRACKERS_24_SQL = [
  "ALTER TABLE activity_types ADD COLUMN measure TEXT NOT NULL DEFAULT 'minutes'",
  "ALTER TABLE activity_types ADD COLUMN unit TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE activity_types ADD COLUMN icon TEXT NOT NULL DEFAULT 'face'",
  "ALTER TABLE activity_types ADD COLUMN color TEXT NOT NULL DEFAULT 'sage'",
  "ALTER TABLE activity_types ADD COLUMN quick TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE activity_types ADD COLUMN goal TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE activity_types ADD COLUMN state TEXT NOT NULL DEFAULT 'active'",
  'ALTER TABLE activity_types ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0',
  `CREATE TABLE IF NOT EXISTS tracker_icon (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    sort INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tracker_color (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    hex TEXT NOT NULL,
    sort INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS measure_type (
    id TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    hint TEXT NOT NULL,
    sort INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS tracker_sync (
    tracker_id TEXT NOT NULL,
    field TEXT NOT NULL,
    dirty INTEGER NOT NULL DEFAULT 1,
    fill INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (tracker_id, field)
  )`,
]

export const MIGRATE_TRACKERS_29_SQL = ["ALTER TABLE activity_types ADD COLUMN alert_min TEXT NOT NULL DEFAULT ''"]
export const MIGRATE_TRACKERS_30_SQL = [
  "ALTER TABLE activity_types ADD COLUMN alert_repeat TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE activity_types ADD COLUMN alert_vibrate TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE activity_types ADD COLUMN alert_message TEXT NOT NULL DEFAULT ''",
]
export const MIGRATE_TRACKERS_31_SQL = ["ALTER TABLE activity_types ADD COLUMN alert_haptic TEXT NOT NULL DEFAULT ''"]
export const MIGRATE_TRACKERS_32_SQL = ["ALTER TABLE activity_types ADD COLUMN alert_haptic_pattern TEXT NOT NULL DEFAULT ''"]
// Existing trackers get a clean `schedule` sync row (creation seeds rows only for new trackers); clean so nothing is pushed before the server knows the field.
export const MIGRATE_TRACKERS_33_SQL = [
  "ALTER TABLE activity_types ADD COLUMN schedule TEXT NOT NULL DEFAULT ''",
  "INSERT OR IGNORE INTO tracker_sync (tracker_id, field, dirty, fill) SELECT id, 'schedule', 0, 0 FROM activity_types",
]

const LIST_TRACKERS_SQL =
  'SELECT id, label, measure, unit, icon, color, quick, goal, alert_min AS alertMin, alert_repeat AS alertRepeat, alert_vibrate AS alertVibrate, alert_haptic AS alertHaptic, alert_haptic_pattern AS alertHapticPattern, alert_message AS alertMessage, state, pinned, sort, schedule FROM activity_types ORDER BY sort, label'
const GET_TRACKER_SQL =
  'SELECT id, label, measure, unit, icon, color, quick, goal, alert_min AS alertMin, alert_repeat AS alertRepeat, alert_vibrate AS alertVibrate, alert_haptic AS alertHaptic, alert_haptic_pattern AS alertHapticPattern, alert_message AS alertMessage, state, pinned, sort, schedule FROM activity_types WHERE id = ?'
const LIST_ICONS_SQL = 'SELECT id, label FROM tracker_icon ORDER BY sort, id'
const LIST_COLORS_SQL = 'SELECT id, label, hex FROM tracker_color ORDER BY sort, id'
const LIST_MEASURES_SQL = 'SELECT id, label, hint FROM measure_type ORDER BY sort, id'
const INSERT_TRACKER_SQL = `INSERT INTO activity_types (id, label, measure, unit, icon, color, quick, goal, alert_min, alert_repeat, alert_vibrate, alert_haptic, alert_haptic_pattern, alert_message, state, pinned, sort)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 0, (SELECT COALESCE(MAX(sort), -1) + 1 FROM activity_types))`
const UPSERT_SYNC_SQL = 'INSERT OR REPLACE INTO tracker_sync (tracker_id, field, dirty, fill) VALUES (?, ?, ?, ?)'
const CLEAR_SYNC_SQL = 'UPDATE tracker_sync SET dirty = 0, fill = 0 WHERE tracker_id = ? AND field = ?'
const OFFER_EXISTING_TRACKERS_SQL = 'UPDATE tracker_sync SET fill = 1 WHERE dirty = 1'
const LIST_DIRTY_TRACKER_FIELDS_SQL = 'SELECT tracker_id AS trackerId, field, fill FROM tracker_sync WHERE dirty = 1'
const LIST_ALL_DIRTY_KEYS_SQL = 'SELECT tracker_id AS trackerId, field FROM tracker_sync WHERE dirty = 1'
const INSERT_REMOTE_TRACKER_SQL = `INSERT OR IGNORE INTO activity_types (id, label, sort)
  VALUES (?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM activity_types))`

const FIELD_COLUMN: Record<TrackerField, string> = {
  label: 'label',
  measure: 'measure',
  unit: 'unit',
  icon: 'icon',
  color: 'color',
  quick: 'quick',
  goal: 'goal',
  alertMin: 'alert_min',
  alertRepeat: 'alert_repeat',
  alertVibrate: 'alert_vibrate',
  alertHaptic: 'alert_haptic',
  alertHapticPattern: 'alert_haptic_pattern',
  alertMessage: 'alert_message',
  state: 'state',
  sort: 'sort',
  schedule: 'schedule',
}
const updateFieldSql = (field: TrackerField) => `UPDATE activity_types SET ${FIELD_COLUMN[field]} = ? WHERE id = ?`
// Fields a new tracker starts empty in; their sync row stays clean until a value is set, so creating a tracker never sends
// a field an older server would reject.
const CLEAN_UNTIL_SET_FIELDS: ReadonlySet<TrackerField> = new Set<TrackerField>(['schedule'])
const SET_PINNED_SQL = 'UPDATE activity_types SET pinned = ? WHERE id = ?'

async function inOrder<T>(items: Iterable<T>, step: (item: T) => Promise<unknown>): Promise<void> {
  await [...items].reduce<Promise<unknown>>((done, item) => done.then(() => step(item)), Promise.resolve())
}

function parseQuick(raw: string): number[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number' && n > 0) : []
  } catch {
    return []
  }
}

function parseOptionalPositive(raw: string): number | null {
  const num = Number(raw)
  return raw !== '' && Number.isFinite(num) && num > 0 ? num : null
}

function toTrackerDef(r: TrackerDbRow): TrackerDef {
  const measure: MeasureType = (MEASURE_TYPES as readonly string[]).includes(r.measure) ? (r.measure as MeasureType) : MEASURE.minutes
  const state: TrackerState = (TRACKER_STATES as readonly string[]).includes(r.state) ? (r.state as TrackerState) : 'active'
  const alertVibrate: AlertVibration = (ALERT_VIBRATIONS as readonly string[]).includes(r.alertVibrate)
    ? (r.alertVibrate as AlertVibration)
    : 'pulse'
  const alertHaptic: AlertHaptic = (ALERT_HAPTICS as readonly string[]).includes(r.alertHaptic)
    ? (r.alertHaptic as AlertHaptic)
    : 'success'
  return {
    id: r.id,
    label: r.label,
    measure,
    unit: r.unit,
    icon: r.icon || 'face',
    color: r.color || 'sage',
    quick: parseQuick(r.quick),
    goal: parseOptionalPositive(r.goal),
    alertMin: parseOptionalPositive(r.alertMin),
    alertRepeat: r.alertRepeat === '1',
    alertVibrate,
    alertHaptic,
    alertHapticPattern: r.alertHapticPattern ?? '',
    alertMessage: r.alertMessage ?? '',
    state,
    pinned: r.pinned === 1,
    sort: r.sort,
    schedule: r.schedule ?? '',
  }
}

export async function listTrackerIcons(db: SqlDriver): Promise<TrackerIcon[]> {
  return db.query<TrackerIcon>(LIST_ICONS_SQL)
}

export async function listTrackerColors(db: SqlDriver): Promise<TrackerColor[]> {
  return db.query<TrackerColor>(LIST_COLORS_SQL)
}

export async function listMeasureTypes(db: SqlDriver): Promise<MeasureTypeOption[]> {
  return db.query<MeasureTypeOption>(LIST_MEASURES_SQL)
}

export async function listTrackers(db: SqlDriver): Promise<TrackerDef[]> {
  const rows = await db.query<TrackerDbRow>(LIST_TRACKERS_SQL)
  return rows.map(toTrackerDef)
}

export async function createTracker(db: SqlDriver, input: NewTrackerInput): Promise<TrackerDef> {
  const label = input.label.trim()
  const id = activityId(label)
  if (!id) throw new Error('Enter a tracker name')
  const existing = await db.query<TrackerDbRow>(GET_TRACKER_SQL, [id])
  if (existing.length > 0) throw new Error(`A tracker named "${existing[0].label}" already exists`)

  const quick = input.quick && input.quick.length > 0 ? JSON.stringify(input.quick) : ''
  const goal = input.goal && input.goal > 0 ? String(Math.round(input.goal)) : ''
  const alertMin = input.alertMin && input.alertMin > 0 ? String(Math.round(input.alertMin)) : ''
  const alertRepeat = input.alertRepeat ? '1' : ''
  const alertVibrate = input.alertVibrate ?? 'pulse'
  const alertHaptic = input.alertHaptic ?? 'success'
  const alertHapticPattern = (input.alertHapticPattern ?? '').trim().slice(0, 60)
  const alertMessage = (input.alertMessage ?? '').trim().slice(0, 120)
  const unit = (input.unit ?? '').trim()
  const icon = input.icon ?? 'face'
  const color = input.color ?? 'sage'

  await db.exec(INSERT_TRACKER_SQL, [id, label, input.measure, unit, icon, color, quick, goal, alertMin, alertRepeat, alertVibrate, alertHaptic, alertHapticPattern, alertMessage])
  const [row] = await db.query<TrackerDbRow>(GET_TRACKER_SQL, [id])
  const created = toTrackerDef(row)
  await inOrder(TRACKER_FIELDS, (field) => db.exec(UPSERT_SYNC_SQL, [id, field, CLEAN_UNTIL_SET_FIELDS.has(field) ? 0 : 1, 0]))
  return created
}

export async function updateTrackerField(db: SqlDriver, trackerId: string, field: TrackerField, value: string): Promise<void> {
  if (field === 'measure') return
  const valid = TrackerFieldChange.parse({ trackerId, field, value })
  await db.exec(updateFieldSql(valid.field), [valid.field === 'sort' ? Number(valid.value) : valid.value, valid.trackerId])
  await db.exec(UPSERT_SYNC_SQL, [valid.trackerId, valid.field, 1, 0])
}

export async function setTrackerPinned(db: SqlDriver, trackerId: string, pinned: boolean): Promise<void> {
  await db.exec(SET_PINNED_SQL, [pinned ? 1 : 0, trackerId])
}

export async function pendingTrackerChanges(db: SqlDriver): Promise<TrackerFieldChange[]> {
  const dirty = await db.query<{ trackerId: string; field: string; fill: number }>(LIST_DIRTY_TRACKER_FIELDS_SQL)
  if (dirty.length === 0) return []
  const trackers = await db.query<TrackerDbRow>(LIST_TRACKERS_SQL)
  const byId = new Map(trackers.map((t) => [t.id, t]))
  const out: TrackerFieldChange[] = []
  for (const d of dirty) {
    const row = byId.get(d.trackerId)
    if (!row || !(TRACKER_FIELDS as readonly string[]).includes(d.field)) continue
    const field = d.field as TrackerField
    const raw = field === 'sort' ? String(row.sort) : String(row[field])
    const parsed = TrackerFieldChange.safeParse({ trackerId: d.trackerId, field, value: raw, ...(d.fill === 1 ? { fill: true } : {}) })
    if (parsed.success) out.push(parsed.data)
  }
  return out
}

export async function markTrackerChangesSynced(db: SqlDriver, sent: readonly Pick<TrackerFieldChange, 'trackerId' | 'field'>[]): Promise<void> {
  await inOrder(sent, (s) => db.exec(CLEAR_SYNC_SQL, [s.trackerId, s.field]))
}

async function applyOneRemoteField(
  db: SqlDriver,
  f: TrackerFieldRow,
  allFields: readonly TrackerFieldRow[],
  dirty: ReadonlySet<string>,
  current: Map<string, TrackerDbRow>,
): Promise<boolean> {
  if (dirty.has(`${f.trackerId}:${f.field}`)) return false
  const parsed = TrackerFieldChange.safeParse({ trackerId: f.trackerId, field: f.field, value: f.value })
  if (!parsed.success) return false

  let changed = false
  if (!current.has(f.trackerId)) {
    const label = allFields.find((x) => x.trackerId === f.trackerId && x.field === 'label')?.value ?? f.trackerId
    await db.exec(INSERT_REMOTE_TRACKER_SQL, [f.trackerId, label])
    const [inserted] = await db.query<TrackerDbRow>(GET_TRACKER_SQL, [f.trackerId])
    if (inserted) current.set(f.trackerId, inserted)
    changed = true
  }

  const existing = current.get(f.trackerId)
  const curVal = existing ? String(existing[parsed.data.field]) : undefined
  if (curVal === parsed.data.value) return changed

  await db.exec(updateFieldSql(parsed.data.field), [
    parsed.data.field === 'sort' ? Number(parsed.data.value) : parsed.data.value,
    parsed.data.trackerId,
  ])
  return true
}

export async function applyRemoteTrackerFields(db: SqlDriver, fields: readonly TrackerFieldRow[]): Promise<boolean> {
  if (fields.length === 0) return false
  const dirtyRows = await db.query<{ trackerId: string; field: string }>(LIST_ALL_DIRTY_KEYS_SQL)
  const dirty = new Set(dirtyRows.map((d) => `${d.trackerId}:${d.field}`))
  const current = new Map((await db.query<TrackerDbRow>(LIST_TRACKERS_SQL)).map((t) => [t.id, t]))
  let changed = false
  await inOrder(fields, async (f) => {
    if (await applyOneRemoteField(db, f, fields, dirty, current)) changed = true
  })
  return changed
}

export async function resetTrackerSync(db: SqlDriver): Promise<void> {
  const rows = await db.query<TrackerDbRow>(LIST_TRACKERS_SQL)
  const pairs = rows.flatMap((row) => TRACKER_FIELDS.map((field) => [row, field] as const))
  // A clean-until-set field with no value stays clean, so an older server is never sent a field it does not know.
  await inOrder(pairs, ([row, field]) => {
    const offer = !CLEAN_UNTIL_SET_FIELDS.has(field) || String(row[field]) !== ''
    return db.exec(UPSERT_SYNC_SQL, [row.id, field, offer ? 1 : 0, offer ? 1 : 0])
  })
}

export async function offerTrackerChanges(db: SqlDriver): Promise<void> {
  await db.exec(OFFER_EXISTING_TRACKERS_SQL)
}
