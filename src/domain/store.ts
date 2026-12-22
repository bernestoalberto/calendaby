import { z } from 'zod'
import type { SqlDriver } from '../db/driver'
import { findDuplicate } from './duplicateEvents'
import { ownedByParent } from './nightSleep'
import { BabyEvent, type DraftEvent } from './events'
import {
  CREATE_NOTE_PHOTO_SQL,
  cacheNotePhoto as cacheNotePhotoRow,
  getNotePhoto as getNotePhotoRow,
  markNotePhotoUploaded as markNotePhotoUploadedRow,
  missingNotePhotoIds as missingNotePhotoIdRows,
  pendingNotePhotoIds as pendingNotePhotoRowIds,
  saveNotePhoto as saveNotePhotoRow,
} from './notePhotoStore'
import { activityId, type ActivityType } from './activities'
import type { AgeNorm } from './ageNorms'
import type { FeedAgeBand } from './feedGuidance.model'
import type { OutgoingSetting, PendingBatch, PendingSettings, RepullMarker, SentSetting } from './store.model'
import type { FeatureRow } from './features'
import type { GrowthRef } from './growthReference'
import { InsightCard } from './insights'
import type { SleepNeed } from './sleepGoal'
import { vaccineId, vaccineProblem, type VaccineType } from './vaccines'
import type { Milestone } from '../knowledge/milestones'
import { LockScreenChoiceRowSchema, type LockScreenChoice, type LockScreenChoiceDbRow } from '../notifications.model'
import { parseCheckupSchedule } from '../knowledge/checkups'
import type { CheckupSchedule, Region } from '../knowledge/checkups.model'
import { GuideSchema, type Guide } from '../knowledge/guidance.model'
import { RedFlagSchema, type RedFlag, type RedFlagDbRow } from '../knowledge/red-flags.model'
import { DEFAULT_LISTS, OPTION_LISTS, optionProblem, type ListId } from './options'
import { PhotoSetting } from './photo'
import { CREATE_UI_CHOICE_SQL, listChoices } from './choiceStore'
import { CREATE_WHATS_NEW_SQL, MIGRATE_WHATS_NEW_23_SQL, listWhatsNew, markWhatsNewSeen as saveWhatsNewSeen } from './whatsNewStore'
import type { WhatsNewItem } from './whatsNew.model'
import {
  MIGRATE_TRACKERS_24_SQL,
  MIGRATE_TRACKERS_29_SQL,
  MIGRATE_TRACKERS_30_SQL,
  MIGRATE_TRACKERS_31_SQL,
  MIGRATE_TRACKERS_32_SQL,
  MIGRATE_TRACKERS_33_SQL,
  applyRemoteTrackerFields,
  createTracker as createTrackerRow,
  listMeasureTypes,
  listTrackerColors,
  listTrackerIcons,
  listTrackers as listTrackerRows,
  markTrackerChangesSynced as markTrackersSynced,
  offerTrackerChanges,
  pendingTrackerChanges as listPendingTrackers,
  resetTrackerSync,
  setTrackerPinned as saveTrackerPinned,
  updateTrackerField as saveTrackerField,
} from './trackerStore'
import {
  addStoredChild,
  CHILDREN_SETTING_KEY,
  applyRemoteChildren as applyRemoteChildRows,
  confirmChildren as confirmChildRows,
  exportStoredChildrenJson,
  importBackupChildren,
  importLegacyChildren,
  listStoredChildren,
  MIGRATE_CHILDREN_34_SQL,
  pendingChildChanges as listPendingChildren,
  removeStoredChild,
  resetChildSync,
  updateStoredChild,
} from './childStore'
import type { ChildFieldChange, ChildFieldRow } from './childSync.model'
import { randomId } from './randomId'
import { inOrder } from './inOrder'
import type { ChildProfile, NewChildInput } from './children.model'
import type { ChildProfilePatch } from './childStore.model'
import type { MeasureTypeOption, NewTrackerInput, TrackerColor, TrackerDef, TrackerIcon } from './trackerStore.model'
import type { TrackerFieldChange } from './trackerSync'
import type { TrackerField, TrackerFieldRow } from './trackerSync.model'
import { resolveChoices } from './choices'
import { ALWAYS_ON } from './featureList'
import type { ChoiceGroup, FeatureOn, UiChoice } from './choices.model'
import { CREATE_REMINDER_SQL, deleteReminder, listReminders, occupiedReminderSlots, saveReminder } from './reminderStore'
import type { Reminder, ReminderWriter } from './reminders.model'
import { SEEDS, type Seed } from './seeds'
import { offerExistingChoices } from './sharedChoices'
import { parseTodayCardRow, type TodayCardRow, type TodayCardDbRow } from './todayCards.model'
import { parseTimingConfig } from './timingConfig'
import { isListKey, isSharedKey, listIdOf, parseListValue, SettingChange, SHARED_LIST_IDS, type ListKey, type SharedListId, type SharedSetting } from './sharedSettings'
import { BACKUP_VERSION, BackupPayloadSchema, isExcludedBackupSetting } from './backup'
import type { BackupImportResult, BackupPayload } from './backup.model'

interface EventStore {
  list(): BabyEvent[]
  append(draft: DraftEvent, loggedBy: string): Promise<BabyEvent>
  remove(id: string): Promise<void>
}

// The shared keys as they were when migration 7 shipped. Frozen: a shipped migration must not change with SHARED_KEYS.
const MIGRATION_7_SHARED_KEYS = ['baby', 'birth', 'tummyGoal', 'babySex', 'dayStart', 'nightStart', 'wakeWindows', 'napLength'] as const

export class DuplicateEventError extends Error {
  readonly existing: BabyEvent

  constructor(existing: BabyEvent, loggedBy?: string) {
    const by = loggedBy && existing.loggedBy !== loggedBy ? `${existing.loggedBy} ` : ''
    super(`Looks like a duplicate of the ${existing.kind} ${by}logged at ${new Date(existing.at).toLocaleTimeString()}`)
    this.existing = existing
  }
}

const SCHEMA_VERSION = 35
/** Data copied during a schema step, idempotent because it reruns if the app stops before the version is saved. */
const MIGRATION_DATA_STEPS: Partial<Record<number, (db: SqlDriver) => Promise<void>>> = { 34: importLegacyChildren }
const GET_SCHEMA_VERSION_SQL = 'PRAGMA user_version'
// PRAGMA takes no bound parameters.
const setSchemaVersionSql = (version: number) => `PRAGMA user_version = ${version}`

const LIST_SETTINGS_SQL = 'SELECT key, value FROM settings'
const LIST_EVENT_BODIES_SQL = 'SELECT body FROM events ORDER BY at'
const QUEUE_CHANGE_SQL = 'INSERT OR REPLACE INTO sync_pending (id, op) VALUES (?, ?)'
const LIST_OPTIONS_SQL = 'SELECT list, value FROM option_list ORDER BY sort, value'
const ADD_OPTION_SQL = 'INSERT OR IGNORE INTO option_list (list, value, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM option_list WHERE list = ?))'
const REMOVE_OPTION_SQL = 'DELETE FROM option_list WHERE list = ? AND value = ?'
const UPDATE_EVENT_SQL = 'UPDATE events SET kind = ?, at = ?, body = ? WHERE id = ?'
// No LIMIT: unreadable rows are skipped in code, so the batch limit applies to readable rows only.
const LIST_PENDING_SQL = `SELECT p.n, p.id, p.op, e.body FROM sync_pending p LEFT JOIN events e ON e.id = p.id ORDER BY p.n`
const OFFER_SETTINGS_SQL = 'UPDATE shared_setting SET fill = 1 WHERE version > synced'
const QUEUE_ALL_EVENTS_SQL = "INSERT OR REPLACE INTO sync_pending (id, op) SELECT id, 'put' FROM events ORDER BY at"
const RESEND_SETTINGS_SQL = 'UPDATE shared_setting SET version = version + 1, fill = 1'
const LIST_FEATURES_SQL = 'SELECT id, label, hint, grp, enabled FROM features ORDER BY sort'
const SET_FEATURE_SQL = 'UPDATE features SET enabled = ? WHERE id = ?'
const LIST_AGE_NORMS_SQL = `SELECT from_weeks AS fromWeeks, to_weeks AS toWeeks, wake_min_low AS wakeMinLow, wake_min_high AS wakeMinHigh,
  naps_low AS napsLow, naps_high AS napsHigh FROM age_norms ORDER BY from_weeks`
const LIST_ACTIVITY_TYPES_SQL = 'SELECT id, label FROM activity_types ORDER BY sort, label'
const ADD_ACTIVITY_TYPE_SQL = 'INSERT OR IGNORE INTO activity_types (id, label, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM activity_types))'
const GET_ACTIVITY_TYPE_SQL = 'SELECT id, label FROM activity_types WHERE id = ?'
const MARK_SETTING_EDITED_SQL = `INSERT INTO shared_setting (key, version, synced, fill) VALUES (?, 1, 0, 0)
  ON CONFLICT(key) DO UPDATE SET version = version + 1, fill = 0`
const PUT_SETTING_SQL = 'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
// LEFT JOIN: a list key has no settings row (option_list is its only copy), so its value is null here.
const LIST_UNSENT_SETTINGS_SQL = `SELECT s.key, v.value, s.version, s.fill FROM shared_setting s LEFT JOIN settings v ON v.key = s.key
  WHERE s.version > s.synced ORDER BY s.key`
const UPSERT_OPTION_SQL = 'INSERT INTO option_list (list, value, sort) VALUES (?, ?, ?) ON CONFLICT(list, value) DO UPDATE SET sort = excluded.sort'
const DELETE_BASES_SQL = "DELETE FROM settings WHERE key LIKE 'base.%'"
const BASE_PREFIX = 'base.'
const NO_BASE = '[]'
/** Most items a parent may add to one list on this phone (the household cap is MAX_LIST_ITEMS). */
const MAX_LOCAL_LIST_ITEMS = 50
// The verb is one of two fixed strings, never input.
const insertEventSql = (verb: 'INSERT' | 'INSERT OR IGNORE') =>
  `${verb} INTO events (id, kind, at, logged_by, body, created_at) VALUES (?, ?, ?, ?, ?, ?)`

const LIST_APPLIED_SEEDS_SQL = 'SELECT id FROM seed_applied'
const MARK_SEED_APPLIED_SQL = 'INSERT OR IGNORE INTO seed_applied (id, applied_at) VALUES (?, ?)'
const RESTORE_OPTION_SQL = 'INSERT OR IGNORE INTO option_list (list, value, sort) VALUES (?, ?, ?)'
const DELETE_SENT_SQL = 'DELETE FROM sync_pending WHERE n = ? AND id = ?'
const GET_PENDING_FOR_EVENT_SQL = 'SELECT n FROM sync_pending WHERE id = ?'
const REPULL_BUILD_KEY = 'syncRepullBuild'
const REPULL_IDS_KEY = 'syncRepullIds'
const COUNT_PENDING_SQL = 'SELECT COUNT(*) AS waiting FROM sync_pending'
const DELETE_EVENT_SQL = 'DELETE FROM events WHERE id = ?'
const MARK_SETTING_SYNCED_SQL = 'UPDATE shared_setting SET synced = ? WHERE key = ? AND version = ?'
const GET_SETTING_DIRTY_SQL = 'SELECT version > synced AS dirty FROM shared_setting WHERE key = ?'
const ADD_SYNCED_SETTING_SQL = 'INSERT OR IGNORE INTO shared_setting (key, version, synced, fill) VALUES (?, 0, 0, 0)'
const TAKE_REMOTE_SETTING_SQL = `INSERT INTO shared_setting (key, version, synced, fill) VALUES (?, 0, 0, 0)
  ON CONFLICT(key) DO UPDATE SET fill = 0`

// An entry this phone already had keeps its origin; the server also sends back what this phone uploaded.
const UPSERT_REMOTE_EVENT_SQL = `INSERT OR REPLACE INTO events (id, kind, at, logged_by, body, created_at, remote)
  VALUES (?, ?, ?, ?, ?, ?, COALESCE((SELECT remote FROM events WHERE id = ?), 1))`
const DROP_REMOTE_PENDING_SQL = 'DELETE FROM sync_pending WHERE id IN (SELECT id FROM events WHERE remote = 1)'
const DROP_REMOTE_EVENTS_SQL = 'DELETE FROM events WHERE remote = 1'

const LIST_TABLES_SQL = "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
const dropTableSql = (name: string) => `DROP TABLE IF EXISTS "${name.replaceAll('"', '""')}"`

const sqlText = (v: string) => `'${v.replaceAll("'", "''")}'`

// The Last cards became the way to log, so the switch that could hide them goes.
const RETIRE_LAST_CARDS_SWITCH_SQL = "DELETE FROM features WHERE id = 'lastCards'"

const CREATE_LOCK_SCREEN_CHOICE_SQL = `CREATE TABLE IF NOT EXISTS lock_screen_choice (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      hint TEXT NOT NULL,
      sort INTEGER NOT NULL,
      generic_title TEXT,
      generic_body TEXT
    )`
const LIST_LOCK_SCREEN_CHOICES_SQL = 'SELECT id, label, hint, sort, generic_title, generic_body FROM lock_screen_choice ORDER BY sort, id'

const MIGRATIONS: Record<number, string[]> = {
  1: [
    `CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      at INTEGER NOT NULL,
      logged_by TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    'CREATE INDEX IF NOT EXISTS events_at ON events(at)',
    'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
  ],
  2: [
    `CREATE TABLE IF NOT EXISTS features (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      hint TEXT NOT NULL,
      grp TEXT NOT NULL,
      sort INTEGER NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1
    )`,
  ],
  3: [
    `CREATE TABLE IF NOT EXISTS activity_types (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      sort INTEGER NOT NULL
    )`,
  ],
  // Version 4 once added crawling, walking and swimming; the seeds (seeds.ts) now plant every starting row.
  4: [],
  5: [
    `CREATE TABLE IF NOT EXISTS age_norms (
      from_weeks INTEGER PRIMARY KEY,
      to_weeks INTEGER NOT NULL,
      wake_min_low INTEGER NOT NULL,
      wake_min_high INTEGER NOT NULL,
      naps_low INTEGER NOT NULL,
      naps_high INTEGER NOT NULL
    )`,
    // An existing row is renamed here; the seed only adds rows that are missing.
    "UPDATE features SET label = 'Coming up & tonight', hint = 'Next nap, feed and bedtime with time ranges' WHERE id = 'insights'",
  ],
  // The outbox: one row per event with a change not yet sent. A new row number on every change lets a sync tell
  // "sent what I read" from "edited again while sending". Everything already on the phone is queued once.
  6: [
    `CREATE TABLE IF NOT EXISTS sync_pending (
      n INTEGER PRIMARY KEY AUTOINCREMENT,
      id TEXT NOT NULL UNIQUE,
      op TEXT NOT NULL CHECK (op IN ('put', 'delete'))
    )`,
    "INSERT OR IGNORE INTO sync_pending (id, op) SELECT id, 'put' FROM events ORDER BY at",
  ],
  // Bookkeeping for the settings the household shares (the values stay in `settings`). `version` goes up on every
  // local edit; a setting is unsent while version > synced. `fill` means "offer this, never override the family".
  7: [
    `CREATE TABLE IF NOT EXISTS shared_setting (
      key TEXT PRIMARY KEY,
      version INTEGER NOT NULL DEFAULT 1,
      synced INTEGER NOT NULL DEFAULT 0,
      fill INTEGER NOT NULL DEFAULT 1
    )`,
    `INSERT OR IGNORE INTO shared_setting (key) SELECT key FROM settings WHERE key IN (${MIGRATION_7_SHARED_KEYS.map(sqlText).join(', ')})`,
  ],
  // The lists a parent can edit. Their starting rows come from the seeds.
  8: [
    `CREATE TABLE IF NOT EXISTS option_list (
      list TEXT NOT NULL,
      value TEXT NOT NULL,
      sort INTEGER NOT NULL,
      PRIMARY KEY (list, value)
    )`,
  ],
  // Which seeds this phone has already planted (see seeds.ts).
  9: ['CREATE TABLE IF NOT EXISTS seed_applied (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)'],
  // 1 for an entry that first arrived from another caregiver's phone, so leaving a family can drop those and keep its own.
  // Entries already on a phone count as its own, because their origin was never recorded.
  10: ['ALTER TABLE events ADD COLUMN remote INTEGER NOT NULL DEFAULT 0'],
  // The WHO growth standards (LMS parameters), planted by the growthRef seed.
  11: [
    `CREATE TABLE IF NOT EXISTS growth_reference (
      sex TEXT NOT NULL,
      kind TEXT NOT NULL,
      month INTEGER NOT NULL,
      l REAL NOT NULL,
      m REAL NOT NULL,
      s REAL NOT NULL,
      PRIMARY KEY (sex, kind, month)
    )`,
  ],
  // The CDC milestone checklists, planted by the milestones seed. A parent's answers are events, not rows here.
  12: [
    `CREATE TABLE IF NOT EXISTS milestone (
      id TEXT PRIMARY KEY,
      age_months INTEGER NOT NULL,
      area TEXT NOT NULL,
      text TEXT NOT NULL,
      sort INTEGER NOT NULL
    )`,
  ],
  // How many hours of sleep a day the CDC gives for each age, planted by the sleepNeed seed.
  13: [
    `CREATE TABLE IF NOT EXISTS sleep_need (
      from_weeks INTEGER PRIMARY KEY,
      to_weeks INTEGER NOT NULL,
      low_hours INTEGER NOT NULL,
      high_hours INTEGER NOT NULL
    )`,
  ],
  // Insight cards the assistant wrote for this phone. Not shared: each phone asks for its own.
  14: [
    `CREATE TABLE IF NOT EXISTS insight (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      topic TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      sources TEXT NOT NULL,
      dismissed INTEGER NOT NULL DEFAULT 0
    )`,
  ],
  // The vaccines a parent can pick from, planted by the vaccineTypes seed. Each vaccination given is an event, not a row here.
  15: [
    `CREATE TABLE IF NOT EXISTS vaccine_type (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      sort INTEGER NOT NULL
    )`,
  ],
  16: [RETIRE_LAST_CARDS_SWITCH_SQL],
  // Pediatric red flags for symptom screening and visit prep, planted by the redFlags-v1 seed.
  17: [
    `CREATE TABLE IF NOT EXISTS red_flag (
      id TEXT PRIMARY KEY,
      urgency TEXT NOT NULL,
      from_weeks INTEGER NOT NULL,
      to_weeks INTEGER NOT NULL,
      patterns TEXT NOT NULL,
      say TEXT NOT NULL,
      source TEXT NOT NULL,
      sort INTEGER NOT NULL
    )`,
  ],
  // The Today cards: name, order, width and the feature switches each needs, planted by the todayCards-v1 seed.
  18: [
    `CREATE TABLE IF NOT EXISTS today_card (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      sort INTEGER NOT NULL,
      size TEXT NOT NULL,
      features TEXT NOT NULL,
      enabled INTEGER NOT NULL
    )`,
  ],
  // How alerts look on a locked Android phone, planted by the lockScreen-v1 seed.
  19: [CREATE_LOCK_SCREEN_CHOICE_SQL],
  20: [CREATE_REMINDER_SQL],
  // Every component's option lists, planted by the uiChoices-v1 seed.
  21: [CREATE_UI_CHOICE_SQL],
  // Rolled-out feature highlights, planted by whatsNew-v1 and future whatsNew-vN seeds.
  22: [CREATE_WHATS_NEW_SQL],
  23: MIGRATE_WHATS_NEW_23_SQL,
  24: MIGRATE_TRACKERS_24_SQL,
  25: [
    `CREATE TABLE IF NOT EXISTS guidance_entry (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      from_weeks INTEGER NOT NULL,
      to_weeks INTEGER NOT NULL,
      text TEXT NOT NULL,
      source TEXT NOT NULL,
      sort INTEGER NOT NULL
    )`,
  ],
  26: [
    `CREATE TABLE IF NOT EXISTS checkup_schedule (
      region TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      note TEXT NOT NULL,
      sources TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS checkup_visit (
      id TEXT PRIMARY KEY,
      region TEXT NOT NULL,
      at_weeks REAL NOT NULL,
      label TEXT NOT NULL,
      vaccines TEXT NOT NULL,
      sort INTEGER NOT NULL
    )`,
  ],
  27: ['CREATE TABLE IF NOT EXISTS stop_word (word TEXT PRIMARY KEY)'],
  28: [
    `CREATE TABLE IF NOT EXISTS feed_age_band (
      max_weeks INTEGER PRIMARY KEY,
      min_oz REAL NOT NULL,
      max_oz REAL NOT NULL,
      suggested_oz REAL NOT NULL,
      feeds_per_day REAL NOT NULL
    )`,
  ],
  29: MIGRATE_TRACKERS_29_SQL,
  30: MIGRATE_TRACKERS_30_SQL,
  31: MIGRATE_TRACKERS_31_SQL,
  32: MIGRATE_TRACKERS_32_SQL,
  33: MIGRATE_TRACKERS_33_SQL,
  34: MIGRATE_CHILDREN_34_SQL,
  35: [CREATE_NOTE_PHOTO_SQL],
}

const LIST_TODAY_CARDS_SQL = 'SELECT id, label, sort, size, features, enabled FROM today_card ORDER BY sort, id'
const SET_TODAY_CARD_ENABLED_SQL = 'UPDATE today_card SET enabled = ? WHERE id = ?'

const LIST_VACCINE_TYPES_SQL = 'SELECT id, label FROM vaccine_type ORDER BY sort, label'
const GET_VACCINE_TYPE_SQL = 'SELECT id, label FROM vaccine_type WHERE id = ?'
const ADD_VACCINE_TYPE_SQL =
  'INSERT OR IGNORE INTO vaccine_type (id, label, sort) VALUES (?, ?, (SELECT COALESCE(MAX(sort), -1) + 1 FROM vaccine_type))'

const INSERT_INSIGHT_SQL = 'INSERT OR IGNORE INTO insight (id, created_at, topic, title, body, sources) VALUES (?, ?, ?, ?, ?, ?)'
const LIST_INSIGHTS_SQL = 'SELECT id, created_at AS createdAt, topic, title, body, sources FROM insight WHERE dismissed = 0 ORDER BY created_at DESC, id LIMIT ?'
const DISMISS_INSIGHT_SQL = 'UPDATE insight SET dismissed = 1 WHERE id = ?'
// Keeps the newest cards; older ones, dismissed or not, are not worth storing.
const TRIM_INSIGHTS_SQL = 'DELETE FROM insight WHERE id NOT IN (SELECT id FROM insight ORDER BY created_at DESC, id LIMIT 60)'
const LIST_SLEEP_NEEDS_SQL = 'SELECT from_weeks AS fromWeeks, to_weeks AS toWeeks, low_hours AS lowHours, high_hours AS highHours FROM sleep_need ORDER BY from_weeks'
const LIST_MILESTONES_SQL = 'SELECT id, age_months AS ageMonths, area, text, sort FROM milestone ORDER BY age_months, sort'
const LIST_GROWTH_REFERENCE_SQL = 'SELECT sex, kind, month, l, m, s FROM growth_reference ORDER BY sex, kind, month'
const LIST_RED_FLAGS_SQL = 'SELECT id, urgency, from_weeks AS fromWeeks, to_weeks AS toWeeks, patterns, say, source, sort FROM red_flag ORDER BY sort, id'
const LIST_GUIDANCE_SQL = 'SELECT topic, from_weeks AS "from", to_weeks AS "to", text, source FROM guidance_entry ORDER BY sort, id'
const GET_CHECKUP_SCHEDULE_SQL = 'SELECT name, note, sources FROM checkup_schedule WHERE region = ?'
const LIST_CHECKUP_VISITS_SQL = 'SELECT at_weeks AS at, label, vaccines FROM checkup_visit WHERE region = ? ORDER BY sort, id'
const LIST_STOP_WORDS_SQL = 'SELECT word FROM stop_word ORDER BY word'
const LIST_FEED_AGE_BANDS_SQL =
  'SELECT max_weeks AS maxWeeks, min_oz AS minOz, max_oz AS maxOz, suggested_oz AS suggestedOz, feeds_per_day AS feedsPerDay FROM feed_age_band ORDER BY max_weeks'

/** A stored event body, or undefined when it is not JSON or not a known event. */
function parseEventBody(body: string): BabyEvent | undefined {
  try {
    const parsed = BabyEvent.safeParse(JSON.parse(body))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

interface RemoteChange {
  event: BabyEvent
  deleted: boolean
}

export type StoredInsight = InsightCard & { id: string; createdAt: number }

/** The localStorage key the first MVP used; its events move into SQLite on first open. */
export const LEGACY_KEY = 'calendaby.events.v1'

/**
 * Events in SQLite, with an in-memory copy so the UI reads synchronously.
 * Each row keeps the full event as JSON and is validated again on read.
 */
export class SqliteEventStore implements EventStore, ReminderWriter {
  private events: BabyEvent[] = []
  private readonly settings = new Map<string, string>()
  private readonly lists = new Map<string, string[]>()
  private cards: TodayCardRow[] = []
  private lockChoices: LockScreenChoice[] = []
  /** Undefined until loaded and after wipe(); an empty list still falls back to the seed rows. */
  private uiChoices: UiChoice[] | undefined
  private whatsNewItems: WhatsNewItem[] = []
  private icons: TrackerIcon[] = []
  private colors: TrackerColor[] = []
  private measures: MeasureTypeOption[] = []
  private readonly db: SqlDriver
  private readonly newId: () => string

  private constructor(db: SqlDriver, newId: () => string) {
    this.db = db
    this.newId = newId
  }

  static async open(
    db: SqlDriver,
    legacy?: Storage,
    newId: () => string = randomId,
    seeds: Seed[] = SEEDS,
  ): Promise<SqliteEventStore> {
    const store = new SqliteEventStore(db, newId)
    const from = await store.migrate()
    await store.plant(seeds, from)
    await offerExistingChoices(db, from === 0)
    if (legacy) await store.importLegacy(legacy)
    await store.load()
    return store
  }

  get persistent(): boolean {
    return this.db.persistent
  }

  /**
   * SQLite cannot say "ADD COLUMN IF NOT EXISTS". If the app was closed after the column was added but before the version
   * number was saved, the step runs again, and a column that is already there is exactly what it wanted.
   */
  private async runStep(sql: string): Promise<void> {
    try {
      await this.db.exec(sql)
    } catch (err) {
      const again = /^ALTER TABLE \w+ ADD COLUMN/i.test(sql) && err instanceof Error && /duplicate column name/i.test(err.message)
      if (!again) throw err
    }
  }

  /** Runs the schema steps this phone has not had yet. Returns the version it started from. */
  private async migrate(): Promise<number> {
    const [{ user_version }] = await this.db.query<{ user_version: number }>(GET_SCHEMA_VERSION_SQL)
    const missing = Array.from({ length: SCHEMA_VERSION - user_version }, (_, i) => user_version + 1 + i)
    await inOrder(missing, async (v) => {
      await inOrder(MIGRATIONS[v], (sql) => this.runStep(sql))
      // Data steps run before the version is saved, so an app killed midway redoes them on the next open.
      await MIGRATION_DATA_STEPS[v]?.(this.db)
      await this.db.exec(setSchemaVersionSql(v))
    })
    return user_version
  }

  /** Plants each seed this phone has not had. `from` is the schema version the phone started at. */
  private async plant(seeds: Seed[], from: number): Promise<void> {
    const done = new Set((await this.db.query<{ id: string }>(LIST_APPLIED_SEEDS_SQL)).map((r) => r.id))
    await inOrder(
      seeds.filter((seed) => !done.has(seed.id)),
      async (seed) => {
        // A phone already past `since` got this data from the migrations that used to plant it; do not plant it again.
        if (!(from > 0 && from >= seed.since)) await inOrder(seed.statements, (sql) => this.db.exec(sql))
        await this.db.exec(MARK_SEED_APPLIED_SQL, [seed.id, Date.now()])
      },
    )
  }

  private async importLegacy(storage: Storage): Promise<void> {
    const raw = storage.getItem(LEGACY_KEY)
    if (!raw) return
    const parsed = z.array(BabyEvent).safeParse(JSON.parse(raw))
    if (parsed.success) {
      await inOrder(parsed.data, (e) => this.insert(e, 'INSERT OR IGNORE'))
    }
    // Keep a copy under another key rather than deleting the parent's only backup.
    storage.setItem(`${LEGACY_KEY}.migrated`, raw)
    storage.removeItem(LEGACY_KEY)
  }

  private async load(): Promise<void> {
    for (const r of await this.db.query<{ key: string; value: string }>(LIST_SETTINGS_SQL)) this.settings.set(r.key, r.value)
    await this.loadLists()
    await this.loadTodayCards()
    await this.loadLockScreenChoices()
    this.uiChoices = await listChoices(this.db)
    this.whatsNewItems = await listWhatsNew(this.db)
    this.icons = await listTrackerIcons(this.db)
    this.colors = await listTrackerColors(this.db)
    this.measures = await listMeasureTypes(this.db)
    await this.reloadEvents()
  }

  private async loadLockScreenChoices(): Promise<void> {
    const rows = await this.db.query<LockScreenChoiceDbRow>(LIST_LOCK_SCREEN_CHOICES_SQL)
    // A row that does not fit is left out; the policy then falls back to off for it.
    this.lockChoices = rows.flatMap((r) => {
      const parsed = LockScreenChoiceRowSchema.safeParse(r)
      return parsed.success ? [parsed.data] : []
    })
  }

  /** The lock screen choices in strictness order (show, hide, off), read from memory. */
  lockScreenChoices(): LockScreenChoice[] {
    return this.lockChoices.map((c) => ({ ...c }))
  }

  /**
   * A group's option list, read from memory as copies: its enabled valid rows, or the seed rows when none are left.
   * `on` filters by each row's features (any-of); the default shows every row. Empty after wipe() until reopened.
   */
  choices(group: ChoiceGroup, on: FeatureOn = ALWAYS_ON): UiChoice[] {
    return this.uiChoices ? resolveChoices(group, this.uiChoices, on) : []
  }

  private async loadTodayCards(): Promise<void> {
    const rows = await this.db.query<TodayCardDbRow>(LIST_TODAY_CARDS_SQL)
    this.cards = rows.flatMap((r) => parseTodayCardRow(r) ?? [])
  }

  /** Feature highlights for the What's New tour, read from memory. */
  whatsNew(): WhatsNewItem[] {
    return this.whatsNewItems.map((i) => ({ ...i }))
  }

  /** Marks specific highlights (or all when omitted) as seen on this phone. */
  async markWhatsNewSeen(ids?: readonly string[]): Promise<void> {
    await saveWhatsNewSeen(this.db, ids)
    const set = ids ? new Set(ids) : undefined
    this.whatsNewItems = this.whatsNewItems.map((i) => (!set || set.has(i.id) ? { ...i, seen: true } : i))
  }

  /** The Today cards in their stored order, read from memory. Rows that do not fit are left out. */
  todayCards(): TodayCardRow[] {
    return this.cards.map((c) => ({ ...c, features: [...c.features] }))
  }

  /** Enables or disables Today cards in SQLite and updates the in-memory list. */
  async setTodayCardsEnabled(enabledById: ReadonlyMap<string, boolean>): Promise<TodayCardRow[]> {
    await inOrder(enabledById.entries(), ([id, enabled]) => this.db.exec(SET_TODAY_CARD_ENABLED_SQL, [enabled ? 1 : 0, id]))
    this.cards = this.cards.map((c) => (enabledById.has(c.id) ? { ...c, enabled: Boolean(enabledById.get(c.id)) } : c))
    return this.todayCards()
  }

  private async reloadEvents(): Promise<void> {
    const rows = await this.db.query<{ body: string }>(LIST_EVENT_BODIES_SQL)
    this.events = rows.flatMap((r) => parseEventBody(r.body) ?? [])
  }

  private async insert(e: BabyEvent, verb: 'INSERT' | 'INSERT OR IGNORE' = 'INSERT'): Promise<void> {
    await this.db.exec(insertEventSql(verb), [e.id, e.kind, e.at, e.loggedBy, JSON.stringify(e), Date.now()])
    await this.queue(e.id, 'put')
  }

  /** REPLACE gives the row a new number, so a sync in flight will not clear a change made after it read. */
  private queue(id: string, op: 'put' | 'delete'): Promise<void> {
    return this.db.exec(QUEUE_CHANGE_SQL, [id, op])
  }

  private async loadLists(): Promise<void> {
    this.lists.clear()
    const rows = await this.db.query<{ list: string; value: string }>(LIST_OPTIONS_SQL)
    for (const r of rows) this.lists.set(r.list, [...(this.lists.get(r.list) ?? []), r.value])
  }

  /** What a list holds right now, in order. Read straight from memory, so screens need not wait. */
  options(list: ListId): string[] {
    return [...(this.lists.get(list) ?? [])]
  }

  allOptions(): Record<ListId, string[]> {
    return Object.fromEntries(OPTION_LISTS.map((l) => [l.id, this.options(l.id)])) as Record<ListId, string[]>
  }

  async addOption(list: ListId, raw: string): Promise<void> {
    const problem = optionProblem(list, raw)
    if (problem) throw new Error(problem)
    if (this.options(list).length >= MAX_LOCAL_LIST_ITEMS) throw new Error(`A list holds at most ${MAX_LOCAL_LIST_ITEMS} items`)
    await this.db.exec(ADD_OPTION_SQL, [list, raw.trim(), list])
    await this.listEdited(list)
  }

  async removeOption(list: ListId, value: string): Promise<void> {
    await this.db.exec(REMOVE_OPTION_SQL, [list, value])
    await this.listEdited(list)
  }

  /** Puts back any of the original items that were removed; anything added stays. */
  async restoreOptions(list: ListId): Promise<void> {
    await inOrder(DEFAULT_LISTS[list].entries(), ([i, value]) => this.db.exec(RESTORE_OPTION_SQL, [list, value, i]))
    await this.listEdited(list)
  }

  /** Rows first, then the dirty marker: a crash in between only loses the marker for an edit already on screen. */
  private async listEdited(list: ListId): Promise<void> {
    await this.loadLists()
    const key = `list.${list}`
    if (isListKey(key)) await this.db.exec(MARK_SETTING_EDITED_SQL, [key])
  }

  /** A shared list as the JSON array the server stores. */
  private listValue(key: ListKey): string {
    return JSON.stringify(this.options(listIdOf(key)))
  }

  /** Upserts the incoming rows in order, then drops extras, then records the base: each step is safe to redo. */
  private async applyRemoteList(key: ListKey, value: string): Promise<boolean> {
    const items = parseListValue(value)
    if (!items) return false
    const list = listIdOf(key)
    const changed = this.listValue(key) !== JSON.stringify(items)
    await inOrder(items.entries(), ([i, item]) => this.db.exec(UPSERT_OPTION_SQL, [list, item, i]))
    await inOrder(this.options(list).filter((v) => !items.includes(v)), (v) => this.db.exec(REMOVE_OPTION_SQL, [list, v]))
    await this.putSetting(`${BASE_PREFIX}${key}`, value)
    await this.db.exec(ADD_SYNCED_SETTING_SQL, [key])
    await this.loadLists()
    return changed
  }

  list(): BabyEvent[] {
    return [...this.events]
  }

  private duplicateWindowMs(): number {
    return parseTimingConfig((key) => this.settings.get(key)).duplicateWindowSec * 1000
  }

  async append(draft: DraftEvent, loggedBy: string): Promise<BabyEvent> {
    const problem = vaccineProblem(draft, Date.now())
    if (problem) throw new Error(problem)
    const dup = findDuplicate(this.events, draft, this.duplicateWindowMs())
    if (dup) throw new DuplicateEventError(dup, loggedBy)
    const event = BabyEvent.parse({ ...draft, id: this.newId(), loggedBy })
    await this.insert(event)
    this.events = [...this.events, event].sort((a, b) => a.at - b.at)
    return event
  }

  /**
   * Adds an entry under an id the caller chose, so the same automatic entry made on two phones is one entry.
   * Returns undefined when that id is already here. Skips the duplicate guard: the id is the guard.
   */
  async appendWithId(draft: DraftEvent, id: string, loggedBy: string): Promise<BabyEvent | undefined> {
    if (this.events.some((e) => e.id === id)) return undefined
    const event = BabyEvent.parse({ ...draft, id, loggedBy })
    await this.insert(event, 'INSERT OR IGNORE')
    this.events = [...this.events, event].sort((a, b) => a.at - b.at)
    return event
  }

  async remove(id: string): Promise<void> {
    await this.db.exec(DELETE_EVENT_SQL, [id])
    await this.queue(id, 'delete')
    this.events = this.events.filter((e) => e.id !== id)
  }

  /** Replaces an event's contents in place, keeping its id and who logged it. */
  async update(id: string, draft: DraftEvent): Promise<BabyEvent> {
    const existing = this.events.find((e) => e.id === id)
    if (!existing) throw new Error('That entry no longer exists')
    const problem = vaccineProblem(draft, Date.now())
    if (problem) throw new Error(problem)
    const event = BabyEvent.parse({ ...ownedByParent(existing, draft), id, loggedBy: existing.loggedBy })
    await this.db.exec(UPDATE_EVENT_SQL, [event.kind, event.at, JSON.stringify(event), id])
    await this.queue(id, 'put')
    this.events = this.events.map((e) => (e.id === id ? event : e)).sort((a, b) => a.at - b.at)
    return event
  }

  /** Up to `limit` unsent changes, oldest first. */
  async pending(limit: number, holdBack: ReadonlySet<string> = new Set()): Promise<PendingBatch> {
    const rows = await this.db.query<{ n: number; id: string; op: string; body: string | null }>(LIST_PENDING_SQL)
    const batch: PendingBatch = { events: [], deleted: [], sent: [], unreadable: 0, unreadableIds: [] }
    for (const r of rows) {
      if (batch.sent.length >= limit) break
      if (holdBack.has(r.id)) continue
      // A put whose event row is gone has nothing to send and can be cleared; an unreadable body stays queued.
      const event = r.op === 'delete' || r.body === null ? null : parseEventBody(r.body)
      if (event === undefined) {
        batch.unreadable += 1
        batch.unreadableIds.push(r.id)
        continue
      }
      batch.sent.push({ n: r.n, id: r.id })
      if (r.op === 'delete') batch.deleted.push(r.id)
      else if (event) batch.events.push(event)
    }
    return batch
  }

  /** How many local changes are still queued for upload. */
  async pendingCount(): Promise<number> {
    const [row] = await this.db.query<{ waiting: number }>(COUNT_PENDING_SQL)
    return Number(row?.waiting ?? 0)
  }

  /** Clears what the server has taken. A row that changed since it was read has a new number and stays. */
  async markSynced(sent: PendingBatch['sent']): Promise<void> {
    await inOrder(sent, ({ n, id }) => this.db.exec(DELETE_SENT_SQL, [n, id]))
  }

  /**
   * Applies what other phones changed. An event with an unsent local change is skipped: that change goes up next
   * and wins, as the later save. Nothing here is queued, or it would bounce back to the server.
   */
  async applyRemote(changes: RemoteChange[]): Promise<number> {
    let applied = 0
    await inOrder(changes, async (change) => {
      if (await this.applyChange(change)) applied++
    })
    return applied
  }

  /** False when the change was skipped. */
  private async applyChange({ event, deleted }: RemoteChange): Promise<boolean> {
    const [waiting] = await this.db.query<{ n: number }>(GET_PENDING_FOR_EVENT_SQL, [event.id])
    if (waiting) return false
    if (deleted) {
      await this.db.exec(DELETE_EVENT_SQL, [event.id])
      this.events = this.events.filter((e) => e.id !== event.id)
    } else {
      await this.db.exec(UPSERT_REMOTE_EVENT_SQL, [event.id, event.kind, event.at, event.loggedBy, JSON.stringify(event), Date.now(), event.id])
      this.events = [...this.events.filter((e) => e.id !== event.id), event].sort((a, b) => a.at - b.at)
    }
    return true
  }

  /** The household this phone last synced with and the last change number it saw there. */
  async syncState(): Promise<{ household: string | undefined; seq: number }> {
    const seq = Number(await this.getSetting('syncSeq'))
    return { household: await this.getSetting('syncHousehold'), seq: Number.isInteger(seq) && seq > 0 ? seq : 0 }
  }

  /** The household is written last: a reset that crashes before it keeps the old one, so the move is seen and redone. */
  async setSyncState(household: string, seq: number): Promise<void> {
    await this.setSetting('syncSeq', String(seq))
    await this.setSetting('syncHousehold', household)
  }

  /** What a later sync must fetch again; empty when nothing was skipped. */
  async repullMarker(): Promise<RepullMarker> {
    const build = (await this.getSetting(REPULL_BUILD_KEY)) || undefined
    const raw = await this.getSetting(REPULL_IDS_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    const ids = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
    return { build, ids }
  }

  async setRepullMarker({ build, ids }: RepullMarker): Promise<void> {
    await this.setSetting(REPULL_BUILD_KEY, build ?? '')
    await this.setSetting(REPULL_IDS_KEY, JSON.stringify(ids))
  }

  /** True while the event has a change queued for upload. */
  async isPending(id: string): Promise<boolean> {
    const [row] = await this.db.query<{ n: number }>(GET_PENDING_FOR_EVENT_SQL, [id])
    return row !== undefined
  }

  /** The first household this phone ever meets: offer its unsent settings without overriding what the family already has. */
  async offerSettings(): Promise<void> {
    await this.db.exec(OFFER_SETTINGS_SQL)
    await offerTrackerChanges(this.db)
  }

  /**
   * A different household: forget the position, drop what other caregivers logged in the one left (it belongs to that
   * family, not this one), and send what this phone logged itself. The new household is written last: until then the
   * old one stays recorded, so a crash midway makes the next sync see the move again and redo every step, which is safe
   * to repeat. Nothing is pushed in between, because the household answer comes before any outbox is sent.
   */
  async resetSync(household: string): Promise<void> {
    await this.db.exec(DROP_REMOTE_PENDING_SQL)
    await this.db.exec(DROP_REMOTE_EVENTS_SQL)
    await this.reloadEvents()
    await this.db.exec(QUEUE_ALL_EVENTS_SQL)
    // Bases belong to the old family: with none, the new family's merge is a union. The household id stays the last write.
    await this.db.exec(DELETE_BASES_SQL)
    for (const key of this.settings.keys()) if (key.startsWith(BASE_PREFIX)) this.settings.delete(key)
    await inOrder(SHARED_LIST_IDS.filter((id) => this.isCustomized(id)), (id) => this.db.exec(ADD_SYNCED_SETTING_SQL, [`list.${id}`]))
    await this.db.exec(RESEND_SETTINGS_SQL)
    await resetTrackerSync(this.db)
    await resetChildSync(this.db)
    await this.putSetting('babyPhotoDirty', this.settings.get('babyPhoto') ? 'fill' : '0')
    await this.setSyncState(household, 0)
  }

  /** Saves fresh cards, newest first when listed. */
  async addInsights(cards: InsightCard[], at: number): Promise<void> {
    await inOrder(cards.entries(), ([i, c]) =>
      this.db.exec(INSERT_INSIGHT_SQL, [`${at}-${i}`, at, c.topic, c.title, c.body, JSON.stringify(c.sources)]),
    )
    await this.db.exec(TRIM_INSIGHTS_SQL)
  }

  /** The cards not yet dismissed. A stored row that no longer fits the card rules is skipped, not shown. */
  async listInsights(limit = 20): Promise<StoredInsight[]> {
    const rows = await this.db.query<{ id: string; createdAt: number; topic: string; title: string; body: string; sources: string }>(LIST_INSIGHTS_SQL, [limit])
    return rows.flatMap((r) => {
      const card = InsightCard.safeParse({ topic: r.topic, title: r.title, body: r.body, sources: JSON.parse(r.sources) })
      return card.success ? [{ ...card.data, id: r.id, createdAt: r.createdAt }] : []
    })
  }

  async dismissInsight(id: string): Promise<void> {
    await this.db.exec(DISMISS_INSIGHT_SQL, [id])
  }

  /** This phone's reminders in slot order; never synced. */
  listReminders(): Promise<Reminder[]> {
    return listReminders(this.db)
  }

  saveReminder(reminder: Reminder): Promise<void> {
    return saveReminder(this.db, reminder)
  }

  deleteReminder(slot: number): Promise<void> {
    return deleteReminder(this.db, slot)
  }

  /** Slots holding a row, including unreadable ones. */
  occupiedReminderSlots(): Promise<number[]> {
    return occupiedReminderSlots(this.db)
  }

  async listSleepNeeds(): Promise<SleepNeed[]> {
    const rows = await this.db.query<{ fromWeeks: number; toWeeks: number; lowHours: number; highHours: number }>(LIST_SLEEP_NEEDS_SQL)
    return rows.map((r) => ({ fromWeeks: r.fromWeeks, toWeeks: r.toWeeks, lowHours: r.lowHours, highHours: r.highHours }))
  }

  async listMilestones(): Promise<Milestone[]> {
    const rows = await this.db.query<{ id: string; ageMonths: number; area: Milestone['area']; text: string; sort: number }>(LIST_MILESTONES_SQL)
    return rows.map((r) => ({ id: r.id, ageMonths: r.ageMonths, area: r.area, text: r.text, sort: r.sort }))
  }

  async listGrowthReference(): Promise<GrowthRef[]> {
    const rows = await this.db.query<{ sex: GrowthRef[0]; kind: GrowthRef[1]; month: number; l: number; m: number; s: number }>(LIST_GROWTH_REFERENCE_SQL)
    return rows.map((r) => [r.sex, r.kind, r.month, r.l, r.m, r.s])
  }

  async listRedFlags(): Promise<RedFlag[]> {
    const rows = await this.db.query<RedFlagDbRow>(LIST_RED_FLAGS_SQL)
    return rows.flatMap((r) => {
      let patterns: unknown
      try {
        patterns = JSON.parse(r.patterns)
      } catch {
        // Skip rows with unreadable JSON rather than crashing the app.
        return []
      }
      const parsed = RedFlagSchema.safeParse({
        id: r.id,
        urgency: r.urgency,
        from: r.fromWeeks,
        to: r.toWeeks,
        patterns,
        say: r.say,
        source: r.source,
        sort: r.sort,
      })
      return parsed.success ? [parsed.data] : []
    })
  }

  async listGuidance(): Promise<Guide[]> {
    const rows = await this.db.query<{ topic: string; from: number; to: number; text: string; source: string }>(LIST_GUIDANCE_SQL)
    return rows.flatMap((r) => {
      const parsed = GuideSchema.safeParse(r)
      return parsed.success ? [parsed.data] : []
    })
  }

  async listCheckupSchedule(region: Region = 'us'): Promise<CheckupSchedule> {
    const [head] = await this.db.query<{ name: string; note: string; sources: string }>(GET_CHECKUP_SCHEDULE_SQL, [region])
    const visitRows = head ? await this.db.query<{ at: number; label: string; vaccines: string }>(LIST_CHECKUP_VISITS_SQL, [region]) : []
    return parseCheckupSchedule(head, visitRows, region)
  }

  async listStopWords(): Promise<string[]> {
    const rows = await this.db.query<{ word: string }>(LIST_STOP_WORDS_SQL)
    return rows.map((r) => r.word)
  }

  /** Exports all user data (events, settings, quick picks, custom types, reminders) as a versioned JSON payload. */
  async exportBackup(nowMs = Date.now()): Promise<BackupPayload> {
    const settings: Record<string, string> = {}
    for (const [key, value] of this.settings) {
      if (!isExcludedBackupSetting(key)) settings[key] = value
    }
    settings[CHILDREN_SETTING_KEY] = await exportStoredChildrenJson(this.db)
    const [activityTypes, vaccineTypes, reminders] = await Promise.all([
      this.listActivityTypes(),
      this.listVaccineTypes(),
      this.listReminders(),
    ])
    return {
      version: BACKUP_VERSION,
      exportedAt: new Date(nowMs).toISOString(),
      events: this.list(),
      settings,
      optionLists: this.allOptions(),
      activityTypes,
      vaccineTypes,
      reminders,
    }
  }

  /** Validates and merges a backup payload into this device's store without overwriting existing events. */
  async importBackup(raw: unknown): Promise<BackupImportResult> {
    const parsed = BackupPayloadSchema.safeParse(raw)
    if (!parsed.success) throw new Error('That file is not a valid Calendaby backup.')
    const data = parsed.data
    const { addedEvents, skippedEvents } = await this.importBackupEvents(data.events)
    const restoredSettings = await this.importBackupSettings(data.settings)
    await importBackupChildren(this.db, data.settings)
    await this.importBackupOptions(data.optionLists)
    await this.importBackupCatalogs(data)
    await this.reloadEvents()
    return { addedEvents, skippedEvents, restoredSettings }
  }

  private async importBackupEvents(events: BackupPayload['events']): Promise<{ addedEvents: number; skippedEvents: number }> {
    const existingIds = new Set(this.events.map((e) => e.id))
    let addedEvents = 0
    let skippedEvents = 0
    await inOrder(events, async (event) => {
      if (existingIds.has(event.id)) {
        skippedEvents++
        return
      }
      await this.insert(event, 'INSERT OR IGNORE')
      existingIds.add(event.id)
      addedEvents++
    })
    return { addedEvents, skippedEvents }
  }

  private async importBackupSettings(settings: Record<string, string>): Promise<number> {
    const entries = Object.entries(settings).filter(([key]) => !isExcludedBackupSetting(key))
    await inOrder(entries, ([key, value]) => this.setSetting(key, value))
    return entries.length
  }

  private async importBackupOptions(optionLists: Record<string, string[]>): Promise<void> {
    const validIds = new Set<string>(OPTION_LISTS.map((l) => l.id))
    const entries = Object.entries(optionLists).filter(([id, items]) => validIds.has(id) && items.length > 0)
    await inOrder(entries, async ([id, items]) => {
      const list = id as ListId
      await inOrder(items.slice(0, MAX_LOCAL_LIST_ITEMS).entries(), ([i, item]) => this.db.exec(UPSERT_OPTION_SQL, [list, item, i]))
      await this.listEdited(list)
    })
  }

  private async importBackupCatalogs(data: BackupPayload): Promise<void> {
    await inOrder(data.activityTypes, (t) => this.db.exec(ADD_ACTIVITY_TYPE_SQL, [t.id, t.label.trim()]))
    await inOrder(data.vaccineTypes, (t) => this.db.exec(ADD_VACCINE_TYPE_SQL, [t.id, t.label.trim()]))
    const usedSlots = new Set(await this.occupiedReminderSlots())
    const newReminders = data.reminders.filter((r) => !usedSlots.has(r.slot))
    await inOrder(newReminders, (r) => this.saveReminder(r))
  }

  /** Keeps a photo taken on this phone and queues it for the household. */
  saveNotePhoto(id: string, photo: string): Promise<void> {
    return saveNotePhotoRow(this.db, id, photo)
  }

  cacheNotePhoto(id: string, photo: string): Promise<void> {
    return cacheNotePhotoRow(this.db, id, photo)
  }

  getNotePhoto(id: string): Promise<string | undefined> {
    return getNotePhotoRow(this.db, id)
  }

  pendingNotePhotoIds(): Promise<string[]> {
    return pendingNotePhotoRowIds(this.db)
  }

  markNotePhotoUploaded(id: string): Promise<void> {
    return markNotePhotoUploadedRow(this.db, id)
  }

  missingNotePhotoIds(ids: readonly string[]): Promise<string[]> {
    return missingNotePhotoIdRows(this.db, ids)
  }

  /** Drops every table and the schema version, so the next open starts like a fresh install with only the seeds. */
  async wipe(): Promise<void> {
    const tables = await this.db.query<{ name: string }>(LIST_TABLES_SQL)
    await inOrder(tables, ({ name }) => this.db.exec(dropTableSql(name)))
    await this.db.exec(setSchemaVersionSql(0))
    this.events = []
    this.cards = []
    this.lockChoices = []
    this.uiChoices = undefined
    this.settings.clear()
    this.lists.clear()
  }

  async listFeatures(): Promise<FeatureRow[]> {
    const rows = await this.db.query<{ id: string; label: string; hint: string; grp: string; enabled: number }>(
      LIST_FEATURES_SQL,
    )
    return rows.map((r) => ({ id: r.id, label: r.label, hint: r.hint, group: r.grp, enabled: r.enabled === 1 }))
  }

  async setFeature(id: string, enabled: boolean): Promise<void> {
    await this.db.exec(SET_FEATURE_SQL, [enabled ? 1 : 0, id])
  }

  async listAgeNorms(): Promise<AgeNorm[]> {
    return this.db.query<AgeNorm>(LIST_AGE_NORMS_SQL)
  }

  async listFeedAgeBands(): Promise<FeedAgeBand[]> {
    const rows = await this.db.query<{ maxWeeks: number; minOz: number; maxOz: number; suggestedOz: number; feedsPerDay: number }>(LIST_FEED_AGE_BANDS_SQL)
    return rows.map((r) => ({ ...r, maxWeeks: r.maxWeeks >= 9999 ? Infinity : r.maxWeeks }))
  }

  async listActivityTypes(): Promise<ActivityType[]> {
    return this.db.query<ActivityType>(LIST_ACTIVITY_TYPES_SQL)
  }

  /** Adds a custom activity ("Music time"); returns the existing one when the id is taken. */
  async addActivityType(label: string): Promise<ActivityType> {
    const id = activityId(label)
    if (!id) throw new Error('Give the activity a name')
    await this.db.exec(ADD_ACTIVITY_TYPE_SQL, [id, label.trim()])
    const [row] = await this.db.query<ActivityType>(GET_ACTIVITY_TYPE_SQL, [id])
    return row
  }

  /** Tracker icons, colors, and measure types from SQLite. */
  trackerIcons(): TrackerIcon[] {
    return this.icons.map((i) => ({ ...i }))
  }

  trackerColors(): TrackerColor[] {
    return this.colors.map((c) => ({ ...c }))
  }

  measureTypes(): MeasureTypeOption[] {
    return this.measures.map((m) => ({ ...m }))
  }

  listTrackers(): Promise<TrackerDef[]> {
    return listTrackerRows(this.db)
  }

  createTracker(input: NewTrackerInput): Promise<TrackerDef> {
    return createTrackerRow(this.db, input)
  }

  updateTrackerField(trackerId: string, field: TrackerField, value: string): Promise<void> {
    return saveTrackerField(this.db, trackerId, field, value)
  }

  setTrackerPinned(trackerId: string, pinned: boolean): Promise<void> {
    return saveTrackerPinned(this.db, trackerId, pinned)
  }

  pendingTrackerChanges(): Promise<TrackerFieldChange[]> {
    return listPendingTrackers(this.db)
  }

  markTrackerChangesSynced(sent: readonly Pick<TrackerFieldChange, 'trackerId' | 'field'>[]): Promise<void> {
    return markTrackersSynced(this.db, sent)
  }

  applyRemoteTrackerFields(fields: readonly TrackerFieldRow[]): Promise<boolean> {
    return applyRemoteTrackerFields(this.db, fields)
  }

  /** Every visible baby, the first built from the shared settings. */
  listChildren(primary: ChildProfile): Promise<ChildProfile[]> {
    return listStoredChildren(this.db, primary)
  }

  addChild(input: NewChildInput): Promise<ChildProfile> {
    return addStoredChild(this.db, input)
  }

  updateChild(id: string, patch: ChildProfilePatch): Promise<void> {
    return updateStoredChild(this.db, id, patch)
  }

  removeChild(id: string): Promise<void> {
    return removeStoredChild(this.db, id)
  }

  pendingChildChanges(skip?: ReadonlySet<string>): Promise<ChildFieldChange[]> {
    return listPendingChildren(this.db, skip)
  }

  confirmChildren(sent: readonly ChildFieldChange[], stored: readonly ChildFieldRow[]): Promise<boolean> {
    return confirmChildRows(this.db, sent, stored)
  }

  applyRemoteChildren(rows: readonly ChildFieldRow[]): Promise<boolean> {
    return applyRemoteChildRows(this.db, rows)
  }

  async listVaccineTypes(): Promise<VaccineType[]> {
    return this.db.query<VaccineType>(LIST_VACCINE_TYPES_SQL)
  }

  /** Adds a custom vaccine ("Yellow fever"); returns the existing one when the id is taken. */
  async addVaccineType(label: string): Promise<VaccineType> {
    const id = vaccineId(label)
    if (!id) throw new Error('Give the vaccine a name')
    await this.db.exec(ADD_VACCINE_TYPE_SQL, [id, label.trim()])
    const [row] = await this.db.query<VaccineType>(GET_VACCINE_TYPE_SQL, [id])
    return row
  }

  getSetting(key: string): Promise<string | undefined> {
    return Promise.resolve(this.settings.get(key))
  }

  /** Same as getSetting, for screens that need the value on their first render. */
  setting(key: string): string | undefined {
    return this.settings.get(key)
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.putSetting(key, value)
    if (key === 'babyPhoto') {
      await this.putSetting('babyPhotoDirty', '1')
    }
    if (isSharedKey(key)) {
      // A deliberate edit wins over the family's value, so it is no longer "fill only".
      await this.db.exec(MARK_SETTING_EDITED_SQL, [key])
    }
  }

  /** Returns the pending baby photo edit if changed locally since last sync, else undefined. */
  pendingBabyPhoto(): Promise<string | undefined> {
    if (this.settings.get('babyPhotoDirty') !== '1') return Promise.resolve(undefined)
    const value = this.settings.get('babyPhoto') ?? ''
    return Promise.resolve(PhotoSetting.safeParse(value).success ? value : undefined)
  }

  /** Returns the local baby photo to offer to a household that has none yet (on upgrade or move), else undefined. */
  offerBabyPhoto(): Promise<string | undefined> {
    const dirty = this.settings.get('babyPhotoDirty')
    if (dirty !== 'fill' && dirty !== undefined) return Promise.resolve(undefined)
    const value = this.settings.get('babyPhoto') ?? ''
    if (!value) return Promise.resolve(undefined)
    return Promise.resolve(PhotoSetting.safeParse(value).success ? value : undefined)
  }

  async markBabyPhotoSynced(): Promise<void> {
    await this.putSetting('babyPhotoDirty', '0')
  }

  /** Applies the household's baby photo from the server unless a local photo edit is waiting to upload. */
  async applyRemoteBabyPhoto(photo: string): Promise<boolean> {
    const dirty = this.settings.get('babyPhotoDirty')
    if (dirty === '1') return false
    if (!PhotoSetting.safeParse(photo).success) return false
    const current = this.settings.get('babyPhoto') ?? ''
    // Never wipe an un-synced or fill-only local photo with an empty server reply.
    if (photo === '' && current !== '' && dirty !== '0') return false
    if (current === photo) return false
    await this.putSetting('babyPhoto', photo)
    await this.putSetting('babyPhotoDirty', '0')
    return true
  }

  private async putSetting(key: string, value: string): Promise<void> {
    // Written first, so a failed write never leaves memory claiming the new value.
    await this.db.exec(PUT_SETTING_SQL, [key, value])
    this.settings.set(key, value)
  }

  /** Shared settings with an edit not yet sent. */
  async pendingSettings(): Promise<PendingSettings> {
    const rows = await this.db.query<{ key: string; value: string | null; version: number; fill: number }>(LIST_UNSENT_SETTINGS_SQL)
    // A change that fails validation stays dirty and is left out of both the request and the sent set.
    const valid = rows.flatMap((r) => {
      const parsed = SettingChange.safeParse({ ...this.outgoingValue(r.key, r.value), onlyIfMissing: r.fill === 1 })
      return isSharedKey(r.key) && parsed.success ? [{ change: parsed.data, sent: { key: r.key, version: r.version, value: parsed.data.value } }] : []
    })
    return { changes: valid.map((v) => v.change), sent: valid.map((v) => v.sent) }
  }

  /** A list goes up from its rows with the base it last had from the family; any other key from settings. */
  private outgoingValue(key: string, value: string | null): OutgoingSetting {
    if (!isListKey(key)) return { key, value }
    return { key, value: this.listValue(key), base: this.settings.get(`${BASE_PREFIX}${key}`) ?? NO_BASE }
  }

  /**
   * A setting edited again while it was being sent keeps its newer version, so it goes up next time. A list's base
   * becomes what was sent before it is marked synced, so a crash in between resends against the right base.
   */
  async markSettingsSynced(sent: SentSetting[]): Promise<void> {
    await inOrder(sent, async ({ key, version, value }) => {
      if (isListKey(key)) await this.putSetting(`${BASE_PREFIX}${key}`, value)
      await this.db.exec(MARK_SETTING_SYNCED_SQL, [version, key, version])
    })
  }

  private isCustomized(list: SharedListId): boolean {
    return JSON.stringify(this.options(list)) !== JSON.stringify(DEFAULT_LISTS[list])
  }

  /** Takes the household's values, except for a setting with an unsent edit. True when anything on screen changes. */
  async applyRemoteSettings(settings: SharedSetting[]): Promise<boolean> {
    let changed = false
    await inOrder(settings, async (setting) => {
      if (await this.applyRemoteSetting(setting)) changed = true
    })
    return changed
  }

  /** True when the value on this phone changed. */
  private async applyRemoteSetting({ key, value }: SharedSetting): Promise<boolean> {
    const [row] = await this.db.query<{ dirty: number }>(GET_SETTING_DIRTY_SQL, [key])
    if (row?.dirty === 1) return false
    if (isListKey(key)) return this.applyRemoteList(key, value)
    if ((await this.getSetting(key)) === value) {
      await this.db.exec(ADD_SYNCED_SETTING_SQL, [key])
      return false
    }
    await this.putSetting(key, value)
    await this.db.exec(TAKE_REMOTE_SETTING_SQL, [key])
    return true
  }
}
