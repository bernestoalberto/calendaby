import type { InviteProblem } from './household.model.js'
import { createHash, randomInt } from 'node:crypto'
import { createClient, type Client } from '@libsql/client'
import { BabyEvent } from '../src/domain/events.js'
import { EntitlementSource, EntitlementState, type Entitlement } from './entitlementTypes.js'
import { mergeList } from '../src/domain/mergeList.js'
import { NOTE_PHOTO_LIMIT, NotePhotoData, NotePhotoId } from '../src/domain/notePhoto.js'
import { PhotoSetting } from '../src/domain/photo.js'
import { ChildFieldChangeSchema, planChildChanges } from '../src/domain/childSync.js'
import type { ChildField, ChildFieldChange, ChildFieldRow } from '../src/domain/childSync.model.js'
import { MAX_HOUSEHOLD_TRACKERS, TrackerFieldChange } from '../src/domain/trackerSync.js'
import type { TrackerField, TrackerFieldRow } from '../src/domain/trackerSync.model.js'
import { FEEDBACK_DAILY_LIMIT } from '../src/domain/feedback.js'
import type { FeedbackEntry, FeedbackInput, FeedbackResult } from '../src/domain/feedback.model.js'
import type { GmailConsent } from '../src/domain/gmailConsent.model.js'
import { isListKey, MAX_LIST_ITEMS, parseListValue, SettingChange, type SharedSetting } from '../src/domain/sharedSettings.js'

/** A stored event body, or undefined when it is not valid JSON or no longer a known event. */
function parseStoredEvent(body: string): BabyEvent | undefined {
  try {
    const parsed = BabyEvent.safeParse(JSON.parse(body))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

/** A text column as a string. A database value of any other type means the schema drifted, so fail loudly. */
function text(value: unknown): string {
  if (typeof value === 'string') return value
  throw new TypeError(`Expected a text column, got ${typeof value}`)
}

interface SharedChange {
  event: BabyEvent
  seq: number
  updatedAt: number
  deleted: boolean
}

interface Member {
  userId: string
  name: string
  role: 'owner' | 'member'
  joinedAt: number
}

/** A problem the caller can show the parent. The message never says whether a code existed, expired or was used. */
export class HouseholdError extends Error {
  readonly problem: InviteProblem

  constructor(problem: InviteProblem, message: string) {
    super(message)
    this.problem = problem
  }
}

/**
 * Storage that keeps a household's data in step across its caregivers' phones (docs/PLAN_SHARING.md). Each caregiver
 * signs in with their own account; the server maps the verified user to a household and passes that id to the event
 * methods, never one taken from the request body.
 */
export interface SharedStore {
  /** The caller's household, created the first time it is needed. A user belongs to one household. */
  ensureHousehold(userId: string, name?: string): Promise<string>
  householdOf(userId: string): Promise<string | undefined>
  members(householdId: string): Promise<Member[]>
  /** A one-time code for the household's owner to share. Stored hashed; valid for 48 hours. */
  createInvite(householdId: string, createdBy: string): Promise<{ code: string; expiresAt: number }>
  /** Who owns the household behind a code, so the joiner can check before accepting. Does not use the code. */
  previewInvite(userId: string, code: string): Promise<{ ownerName: string }>
  /**
   * Joins the household behind a code as a member, leaving any household they were in. If they owned the one they leave,
   * its longest-standing member becomes the owner.
   */
  redeemInvite(userId: string, code: string, name?: string): Promise<string>
  /** The owner removes someone. Their logs stay; they lose access. False when they were not a member. */
  removeMember(householdId: string, ownerId: string, userId: string): Promise<boolean>
  /** A non-owner leaves. */
  leave(userId: string): Promise<void>
  /**
   * Erases what the server keeps about a user. Alone, their household and its log go with them; in a family, the shared
   * log stays with the others, they stop being a member and the longest-standing member becomes owner if needed.
   */
  forget(userId: string): Promise<void>
  /** Inserts or updates events. A deleted event is not brought back by a late upload from another phone. */
  putEvents(householdId: string, events: BabyEvent[]): Promise<number>
  /** Events that happened at or after `fromAt` and are not deleted, oldest first. */
  recentEvents(householdId: string, fromAt: number): Promise<BabyEvent[]>
  /** Marks events deleted but keeps them so other phones learn about it. Returns how many there were to delete. */
  deleteEvents(householdId: string, ids: string[]): Promise<number>
  /**
   * Applies a phone's setting updates (the later write wins, except `onlyIfMissing`, which never replaces a value)
   * and returns every shared setting the household has.
   */
  syncSettings(householdId: string, changes: SettingChange[]): Promise<SharedSetting[]>
  /** Applies tracker field updates (measure is insert-only; capped per household) and returns every stored field. */
  syncTrackers(householdId: string, changes: TrackerFieldChange[]): Promise<TrackerFieldRow[]>
  /** Applies extra baby profile field updates (later save wins, `onlyIfMissing` never replaces; capped) and returns every stored field. */
  syncChildren(householdId: string, changes: ChildFieldChange[]): Promise<ChildFieldRow[]>
  /** The household's shared baby photo as a JPEG data URL, or undefined when none is set. */
  getBabyPhoto(householdId: string): Promise<string | undefined>
  /** Saves or clears (`''`) the household's shared baby photo. */
  setBabyPhoto(householdId: string, photo: string): Promise<void>
  /** One photo attached to a note, or undefined. Scoped to the household: another household's id finds nothing. */
  getNotePhoto(householdId: string, id: string): Promise<string | undefined>
  /** Keeps a note photo under its id. An id already stored stays as it is; past NOTE_PHOTO_LIMIT it throws `photo_limit`. */
  putNotePhoto(householdId: string, id: string, photo: string): Promise<void>
  /**
   * Changes after `since` (0 for everything), oldest first, with the number to ask from next time. At most `limit` come
   * back; `more` says to ask again from `seq`.
   */
  changesSince(householdId: string, since: number, limit?: number): Promise<{ changes: SharedChange[]; seq: number; more: boolean; skipped: number }>
  /** Saves what Play or Stripe says about a buyer's subscription. 'token_in_use' when that token/subscription id already belongs to someone else. */
  putEntitlement(entitlement: Entitlement, purchaseToken: string): Promise<'saved' | 'token_in_use'>
  /** The user's own subscription and those of their household's members, without any token. */
  entitlementsFor(userId: string): Promise<Entitlement[]>
  /** Stripe customer + trial-used state for a user, if any. */
  getStripeCustomer(userId: string): Promise<{ customerId: string | null; trialUsed: boolean } | undefined>
  /** Saves or updates a user's Stripe customer id and trial-used flag. */
  upsertStripeCustomer(userId: string, customerId: string | null, trialUsed: boolean, updatedAt: number): Promise<void>
  /** Looks up the Calendaby user id for a Stripe customer id. */
  userByStripeCustomer(customerId: string): Promise<string | undefined>
  /** Saves a user's Google OAuth refresh token for Gmail/Calendar access (e.g. from native PKCE). */
  saveGoogleToken(userId: string, token: { refreshToken: string; scopes: string; email: string }): Promise<void>
  /** Returns the stored Google OAuth refresh token for a user, if any. */
  getGoogleToken(userId: string): Promise<{ refreshToken: string; scopes: string; email: string } | undefined>
  /** Deletes any stored Google OAuth refresh token for a user. */
  deleteGoogleToken(userId: string): Promise<void>
  /** The user's agreement to the wider Gmail search, whatever its version, or undefined when there is none. */
  getGmailConsent(userId: string): Promise<GmailConsent | undefined>
  /** Records that the user agreed, now, to this version of the consent text. */
  setGmailConsent(userId: string, version: number): Promise<void>
  /** Withdraws the user's agreement. */
  removeGmailConsent(userId: string): Promise<void>
  /** Keeps a message for the owner, unless the sender already sent their daily allowance. */
  addFeedback(userId: string, input: FeedbackInput): Promise<FeedbackResult>
  /** The newest messages first, for the owner script. Never served over HTTP. */
  listFeedback(limit: number): Promise<FeedbackEntry[]>
}

const DAY_MS = 24 * 3_600_000
// One statement: the count and the insert cannot be split by a concurrent request.
const INSERT_FEEDBACK_SQL = `INSERT INTO feedback (id, user_id, title, body, created_at)
  SELECT ?1, ?2, ?3, ?4, ?5
  WHERE (SELECT COUNT(*) FROM feedback WHERE user_id = ?2 AND created_at > ?6) < ?7`
const LIST_FEEDBACK_SQL = 'SELECT id, user_id, title, body, created_at FROM feedback ORDER BY created_at DESC LIMIT ?'
const INVITE_TTL_MS = 48 * 3_600_000
const MAX_FAILED_TRIES = 5
const TRY_WINDOW_MS = 10 * 60_000
// No 0/O/1/I/L, so a code read aloud or typed from a screenshot survives.
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

const INVITE_STATE_SQL = 'SELECT used_at FROM invite WHERE code_hash = ?'
const RENAME_MEMBER_SQL = 'UPDATE member SET name = ? WHERE user_id = ? AND name <> ?'
// If the one who moved was the old family's owner, the longest-standing member takes over; otherwise nothing changes.
const PROMOTE_SUCCESSOR_SQL = `UPDATE member SET role = 'owner'
  WHERE user_id = (SELECT user_id FROM member WHERE household_id = ?1 ORDER BY joined_at, user_id LIMIT 1)
    AND NOT EXISTS (SELECT 1 FROM member WHERE household_id = ?1 AND role = 'owner')`

const MARK_EVENT_DELETED_SQL = `UPDATE event SET deleted_at = ?, updated_at = ?, seq = (SELECT seq + 1 FROM household WHERE id = ?)
  WHERE household_id = ? AND id = ? AND deleted_at IS NULL`
// Takes the change number only when the statement before it really deleted something.
const ADVANCE_SEQ_IF_CHANGED_SQL = 'UPDATE household SET seq = seq + 1 WHERE id = ? AND changes() > 0'

// Concurrent list edits retry this many times before the request fails.
const MAX_MERGE_ATTEMPTS = 5
const EMPTY_LIST = '[]'
const FILL_SETTING_SQL = 'INSERT OR IGNORE INTO household_setting (household_id, key, value, updated_at) VALUES (?, ?, ?, ?)'
const PUT_SETTING_SQL = `INSERT INTO household_setting (household_id, key, value, updated_at) VALUES (?, ?, ?, ?)
  ON CONFLICT (household_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
const GET_SETTING_SQL = 'SELECT value FROM household_setting WHERE household_id = ? AND key = ?'
// Compare-and-swap: writes only while the stored value is still the one read.
const SWAP_SETTING_SQL = 'UPDATE household_setting SET value = ?, updated_at = ? WHERE household_id = ? AND key = ? AND value = ?'
const RECENT_EVENTS_SQL = 'SELECT body FROM event WHERE household_id = ? AND at >= ? AND deleted_at IS NULL ORDER BY at'
const LIST_HOUSEHOLD_SETTINGS_SQL = 'SELECT key, value FROM household_setting WHERE household_id = ? ORDER BY key'
const GET_PHOTO_SQL = 'SELECT photo FROM household_photo WHERE household_id = ?'
const SET_PHOTO_SQL = `INSERT INTO household_photo (household_id, photo, updated_at) VALUES (?, ?, ?)
  ON CONFLICT (household_id) DO UPDATE SET photo = excluded.photo, updated_at = excluded.updated_at`
const GET_NOTE_PHOTO_SQL = 'SELECT photo FROM note_photo WHERE household_id = ? AND id = ?'
const COUNT_NOTE_PHOTOS_SQL = 'SELECT COUNT(*) AS n FROM note_photo WHERE household_id = ?'
const INSERT_NOTE_PHOTO_SQL = 'INSERT OR IGNORE INTO note_photo (household_id, id, photo, created_at) VALUES (?, ?, ?, ?)'
const DELETE_PHOTO_SQL = 'DELETE FROM household_photo WHERE household_id = ?'
const FILL_TRACKER_FIELD_SQL =
  'INSERT OR IGNORE INTO household_tracker_field (household_id, tracker_id, field, value, updated_at) VALUES (?, ?, ?, ?, ?)'
const PUT_TRACKER_FIELD_SQL = `INSERT INTO household_tracker_field (household_id, tracker_id, field, value, updated_at) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT (household_id, tracker_id, field) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
const LIST_TRACKER_FIELDS_SQL = 'SELECT tracker_id, field, value FROM household_tracker_field WHERE household_id = ? ORDER BY tracker_id, field'
const LIST_TRACKER_IDS_SQL = 'SELECT DISTINCT tracker_id FROM household_tracker_field WHERE household_id = ?'
const FILL_CHILD_FIELD_SQL =
  'INSERT OR IGNORE INTO household_child_field (household_id, child_id, field, value, updated_at) VALUES (?, ?, ?, ?, ?)'
const PUT_CHILD_FIELD_SQL = `INSERT INTO household_child_field (household_id, child_id, field, value, updated_at) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT (household_id, child_id, field) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
const LIST_CHILD_FIELDS_SQL = 'SELECT child_id, field, value FROM household_child_field WHERE household_id = ? ORDER BY child_id, field'
const DELETE_CHILD_PHOTO_SQL = "DELETE FROM household_child_field WHERE household_id = ? AND child_id = ? AND field = 'photo'"

const TOKEN_OWNER_SQL ='SELECT user_id FROM entitlement WHERE purchase_token = ?'
const UPSERT_ENTITLEMENT_SQL = `INSERT INTO entitlement (user_id, product_id, purchase_token, state, expires_at, auto_renewing, updated_at, source)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET product_id = excluded.product_id, purchase_token = excluded.purchase_token,
    state = excluded.state, expires_at = excluded.expires_at, auto_renewing = excluded.auto_renewing, updated_at = excluded.updated_at, source = excluded.source`
// The caller's own row and their household's. The purchase token is never selected.
const HOUSEHOLD_ENTITLEMENTS_SQL = `SELECT user_id, product_id, state, expires_at, auto_renewing, updated_at, source FROM entitlement
  WHERE user_id = ?1 OR user_id IN (SELECT user_id FROM member WHERE household_id = (SELECT household_id FROM member WHERE user_id = ?1))`
const GET_STRIPE_CUSTOMER_SQL = 'SELECT customer_id, trial_used FROM stripe_customer WHERE user_id = ?'
const UPSERT_STRIPE_CUSTOMER_SQL = `INSERT INTO stripe_customer (user_id, customer_id, trial_used, updated_at)
  VALUES (?, ?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET customer_id = COALESCE(excluded.customer_id, stripe_customer.customer_id),
    trial_used = MAX(stripe_customer.trial_used, excluded.trial_used), updated_at = excluded.updated_at`
const USER_BY_STRIPE_CUSTOMER_SQL = 'SELECT user_id FROM stripe_customer WHERE customer_id = ?'
const UPSERT_GOOGLE_TOKEN_SQL = `INSERT INTO google_token (user_id, refresh_token, scopes, email, updated_at)
  VALUES (?, ?, ?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET refresh_token = excluded.refresh_token, scopes = excluded.scopes,
    email = excluded.email, updated_at = excluded.updated_at`
const GET_GOOGLE_TOKEN_SQL = 'SELECT refresh_token, scopes, email FROM google_token WHERE user_id = ?'
const DELETE_GOOGLE_TOKEN_SQL = 'DELETE FROM google_token WHERE user_id = ?'
const GET_GMAIL_CONSENT_SQL = 'SELECT version, agreed_at FROM gmail_consent WHERE user_id = ?'
const UPSERT_GMAIL_CONSENT_SQL = `INSERT INTO gmail_consent (user_id, version, agreed_at) VALUES (?, ?, ?)
  ON CONFLICT (user_id) DO UPDATE SET version = excluded.version, agreed_at = excluded.agreed_at`
const DELETE_GMAIL_CONSENT_SQL = 'DELETE FROM gmail_consent WHERE user_id = ?'

const FORGET_USER_SQL = [
  'DELETE FROM member WHERE user_id = ?',
  'DELETE FROM entitlement WHERE user_id = ?',
  'DELETE FROM stripe_customer WHERE user_id = ?',
  'DELETE FROM google_token WHERE user_id = ?',
  'DELETE FROM invite WHERE created_by = ?',
  'DELETE FROM failed_try WHERE user_id = ?',
  'DELETE FROM feedback WHERE user_id = ?',
  DELETE_GMAIL_CONSENT_SQL,
]
const FORGET_HOUSEHOLD_SQL = [
  'DELETE FROM event WHERE household_id = ?',
  'DELETE FROM household_setting WHERE household_id = ?',
  'DELETE FROM household_photo WHERE household_id = ?',
  'DELETE FROM note_photo WHERE household_id = ?',
  'DELETE FROM household_tracker_field WHERE household_id = ?',
  'DELETE FROM household_child_field WHERE household_id = ?',
  'DELETE FROM invite WHERE household_id = ?',
  'DELETE FROM household WHERE id = ?',
]

// Each entry runs once, in order. Never edit an entry that has shipped; add a new one.
const MIGRATIONS: string[][] = [
  [
    // seq is the household's change counter: every create, edit or delete takes the next number.
    `CREATE TABLE household (
      id TEXT PRIMARY KEY,
      created_at INTEGER NOT NULL,
      seq INTEGER NOT NULL DEFAULT 0
    )`,
    `CREATE TABLE member (
      user_id TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES household(id),
      role TEXT NOT NULL CHECK (role IN ('owner', 'member')),
      name TEXT NOT NULL,
      joined_at INTEGER NOT NULL
    )`,
    `CREATE TABLE invite (
      code_hash TEXT PRIMARY KEY,
      household_id TEXT NOT NULL REFERENCES household(id),
      created_by TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER
    )`,
    'CREATE TABLE failed_try (user_id TEXT NOT NULL, at INTEGER NOT NULL)',
    `CREATE TABLE event (
      household_id TEXT NOT NULL REFERENCES household(id),
      id TEXT NOT NULL,
      at INTEGER NOT NULL,
      body TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER,
      seq INTEGER NOT NULL,
      PRIMARY KEY (household_id, id)
    )`,
    'CREATE INDEX event_by_seq ON event (household_id, seq)',
  ],
  [
    `CREATE TABLE household_setting (
      household_id TEXT NOT NULL REFERENCES household(id),
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (household_id, key)
    )`,
  ],
  [
    // docs/PLAN_SUBSCRIPTION.md. One row per buyer; the token is a secret and the UNIQUE keeps one token from two accounts.
    `CREATE TABLE entitlement (
      user_id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      purchase_token TEXT NOT NULL UNIQUE,
      state TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      auto_renewing INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
  [
    // docs/PLAN_PHOTOS.md. One shared baby photo per household (small centre-cropped JPEG data URL).
    `CREATE TABLE household_photo (
      household_id TEXT PRIMARY KEY REFERENCES household(id),
      photo TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
  [
    // docs/PLAN_TRACKERS.md Phase 2. One row per (household, tracker, field) so concurrent edits merge cleanly.
    `CREATE TABLE household_tracker_field (
      household_id TEXT NOT NULL REFERENCES household(id),
      tracker_id TEXT NOT NULL,
      field TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (household_id, tracker_id, field)
    )`,
  ],
  [
    // docs/PLAN_SUBSCRIPTION.md Phase 1b: track entitlement source ('play' | 'stripe') and Stripe customer/trial eligibility.
    `ALTER TABLE entitlement ADD COLUMN source TEXT NOT NULL DEFAULT 'play'`,
    `CREATE TABLE stripe_customer (
      user_id TEXT PRIMARY KEY,
      customer_id TEXT UNIQUE,
      trial_used INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    )`,
  ],
  [
    // Per-user Google OAuth refresh token for native (Android/iOS) Gmail and Calendar access.
    `CREATE TABLE google_token (
      user_id TEXT PRIMARY KEY,
      refresh_token TEXT NOT NULL,
      scopes TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    )`,
  ],
  [
    // Extra baby profiles (not the first, which stays on shared settings), one row per field so concurrent edits merge.
    `CREATE TABLE household_child_field (
      household_id TEXT NOT NULL REFERENCES household(id),
      child_id TEXT NOT NULL,
      field TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (household_id, child_id, field)
    )`,
  ],
  [
    // Messages parents send the owner from the app. Read with the owner script (scripts/feedback.mjs) and also emailed to
    // the owner when email is configured (feedbackEmail.ts).
    `CREATE TABLE feedback (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    'CREATE INDEX feedback_by_user ON feedback (user_id, created_at)',
  ],
  [
    // Pictures attached to notes. The note event holds only the id, so pulls and the agent never carry image data.
    `CREATE TABLE note_photo (
      household_id TEXT NOT NULL,
      id TEXT NOT NULL,
      photo TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (household_id, id)
    )`,
  ],
  [
    // docs/PLAN_GMAIL_HEALTH.md. Who agreed to the wider Gmail search, and to which version of the text.
    `CREATE TABLE gmail_consent (
      user_id TEXT PRIMARY KEY,
      version INTEGER NOT NULL,
      agreed_at INTEGER NOT NULL
    )`,
  ],
]

const APPLIED_VERSION_SQL = 'SELECT MAX(version) AS v FROM schema_version'

async function appliedVersion(db: Client): Promise<number> {
  const { rows } = await db.execute(APPLIED_VERSION_SQL)
  return Number(rows[0]?.v ?? 0)
}

async function migrate(db: Client): Promise<void> {
  await db.execute('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)')
  const done = await appliedVersion(db)
  // One ordered batch (a single transaction): either every pending migration applies or none does.
  const pending = MIGRATIONS.slice(done).flatMap((statements, i) => [
    ...statements,
    { sql: 'INSERT INTO schema_version (version) VALUES (?)', args: [done + i + 1] },
  ])
  if (pending.length === 0) return
  try {
    await db.batch(pending, 'write')
  } catch (err) {
    // Two server instances starting together both saw the old version; the loser's batch was rolled back, and the winner's
    // tables are there. Only that case is fine, so check the version again before giving up.
    if ((await appliedVersion(db)) >= MIGRATIONS.length) {
      console.warn('Migration batch failed, but another instance already applied every version:', err instanceof Error ? err.message : err)
      return
    }
    throw err
  }
}

// Phones and messaging apps swap the hyphen for an en dash, a non-breaking hyphen or a space, so only letters and digits count.
const hashCode = (code: string) => createHash('sha256').update(code.toUpperCase().replaceAll(/[^A-Z0-9]/g, '')).digest('hex')

function newCode(): string {
  const chars = Array.from({ length: 6 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)])
  return `${chars.slice(0, 3).join('')}-${chars.slice(3).join('')}`
}

interface Options {
  url?: string
  authToken?: string
  now?: () => number
}

export async function openShared(options: Options = {}): Promise<SharedStore> {
  const url = options.url ?? process.env.TURSO_DATABASE_URL ?? 'file:calendaby-shared.db'
  const authToken = options.authToken ?? process.env.TURSO_AUTH_TOKEN
  const now = options.now ?? Date.now
  const db = createClient({ url, authToken })
  await migrate(db)

  const householdOf = async (userId: string) => {
    const { rows } = await db.execute({ sql: 'SELECT household_id FROM member WHERE user_id = ?', args: [userId] })
    return rows[0] ? text(rows[0].household_id) : undefined
  }

  const members = async (householdId: string): Promise<Member[]> => {
    const { rows } = await db.execute({
      sql: 'SELECT user_id, name, role, joined_at FROM member WHERE household_id = ? ORDER BY joined_at',
      args: [householdId],
    })
    return rows.map((r) => ({
      userId: text(r.user_id),
      name: text(r.name),
      role: r.role === 'owner' ? 'owner' : 'member',
      joinedAt: Number(r.joined_at),
    }))
  }

  const ensureHousehold = async (userId: string, name?: string) => {
    const existing = await householdOf(userId)
    if (existing) {
      // The household can start before the phone knows the caregiver's name, so a later real name replaces the placeholder.
      if (name) await db.execute({ sql: RENAME_MEMBER_SQL, args: [name, userId, name] })
      return existing
    }
    const id = crypto.randomUUID()
    const at = now()
    await db.batch(
      [
        { sql: 'INSERT INTO household (id, created_at) VALUES (?, ?)', args: [id, at] },
        { sql: "INSERT INTO member (user_id, household_id, role, name, joined_at) VALUES (?, ?, 'owner', ?, ?)", args: [userId, id, name ?? 'Parent', at] },
      ],
      'write',
    )
    return id
  }

  /** Counts a wrong code against the user; too many in a short time locks guessing out. */
  async function guard(userId: string): Promise<void> {
    const { rows } = await db.execute({
      sql: 'SELECT COUNT(*) AS n FROM failed_try WHERE user_id = ? AND at > ?',
      args: [userId, now() - TRY_WINDOW_MS],
    })
    if (Number(rows[0].n) >= MAX_FAILED_TRIES) {
      throw new HouseholdError('too_many_attempts', 'Too many wrong codes. Try again in a few minutes.')
    }
  }

  async function refusalReason(code: string): Promise<'no such code' | 'already used' | 'expired'> {
    const { rows } = await db.execute({ sql: INVITE_STATE_SQL, args: [hashCode(code)] })
    if (!rows[0]) return 'no such code'
    return rows[0].used_at === null ? 'expired' : 'already used'
  }

  async function findInvite(userId: string, code: string) {
    await guard(userId)
    const { rows } = await db.execute({
      sql: 'SELECT household_id FROM invite WHERE code_hash = ? AND used_at IS NULL AND expires_at > ?',
      args: [hashCode(code), now()],
    })
    if (!rows[0]) {
      await db.execute({ sql: 'INSERT INTO failed_try (user_id, at) VALUES (?, ?)', args: [userId, now()] })
      // The parent only sees one vague message on purpose; the reason goes to the server log, without the code.
      console.warn('invite refused', { reason: await refusalReason(code), user: userId.slice(-6) })
      throw new HouseholdError('invalid', 'That code did not work. Ask for a new one.')
    }
    return text(rows[0].household_id)
  }

  /**
   * Merges one list edit by compare-and-swap: the write lands only if the stored value is still the one read, else it
   * reads again. False when the merged list would be too long (the key stays as it was).
   */
  async function mergeListSetting(householdId: string, c: SettingChange, at: number, attempt = 1): Promise<boolean> {
    const { rows } = await db.execute({ sql: GET_SETTING_SQL, args: [householdId, c.key] })
    const current = rows[0] ? text(rows[0].value) : undefined
    const merged = mergeList(parseListValue(current ?? EMPTY_LIST) ?? [], parseListValue(c.base ?? EMPTY_LIST) ?? [], parseListValue(c.value) ?? [])
    if (merged.length > MAX_LIST_ITEMS) return false
    const next = JSON.stringify(merged)
    if (next === current) return true
    const write =
      current === undefined
        ? { sql: FILL_SETTING_SQL, args: [householdId, c.key, next, at] }
        : { sql: SWAP_SETTING_SQL, args: [next, at, householdId, c.key, current] }
    const [result] = await db.batch([write], 'write')
    if (result.rowsAffected > 0) return true
    if (attempt >= MAX_MERGE_ATTEMPTS) throw new Error(`Could not merge ${c.key}: too many concurrent writers`)
    return mergeListSetting(householdId, c, at, attempt + 1)
  }

  async function childFields(householdId: string): Promise<ChildFieldRow[]> {
    const { rows } = await db.execute({ sql: LIST_CHILD_FIELDS_SQL, args: [householdId] })
    return rows.map((r) => ({ childId: text(r.child_id), field: text(r.field) as ChildField, value: text(r.value) }))
  }

  return {
    householdOf,
    members,
    ensureHousehold,

    async createInvite(householdId, createdBy) {
      const owner = (await members(householdId)).some((m) => m.userId === createdBy && m.role === 'owner')
      if (!owner) throw new HouseholdError('not_owner', 'Only the owner can invite')
      const code = newCode()
      const expiresAt = now() + INVITE_TTL_MS
      await db.execute({
        sql: 'INSERT INTO invite (code_hash, household_id, created_by, expires_at) VALUES (?, ?, ?, ?)',
        args: [hashCode(code), householdId, createdBy, expiresAt],
      })
      return { code, expiresAt }
    },

    async previewInvite(userId, code) {
      const householdId = await findInvite(userId, code)
      const owner = (await members(householdId)).find((m) => m.role === 'owner')
      return { ownerName: owner?.name ?? 'A parent' }
    },

    async redeemInvite(userId, code, name = 'Parent') {
      const householdId = await findInvite(userId, code)
      const current = await householdOf(userId)
      if (current === householdId) return householdId
      const at = now()
      // Marking the code used in the same batch is what makes it single-use.
      const results = await db.batch(
        [
          { sql: 'UPDATE invite SET used_at = ? WHERE code_hash = ? AND used_at IS NULL', args: [at, hashCode(code)] },
          {
            // Replacing by user id moves them; changes() is the code update, so nothing moves if someone else used it first.
            sql: "INSERT OR REPLACE INTO member (user_id, household_id, role, name, joined_at) SELECT ?, ?, 'member', ?, ? WHERE changes() > 0",
            args: [userId, householdId, name, at],
          },
          { sql: PROMOTE_SUCCESSOR_SQL, args: [current ?? ''] },
        ],
        'write',
      )
      if (results[1].rowsAffected === 0) throw new HouseholdError('invalid', 'That code did not work. Ask for a new one.')
      return householdId
    },

    async removeMember(householdId, ownerId, userId) {
      const list = await members(householdId)
      if (!list.some((m) => m.userId === ownerId && m.role === 'owner')) throw new HouseholdError('not_owner', 'Only the owner can remove someone')
      if (userId === ownerId) throw new HouseholdError('owner_leaving', 'The owner cannot be removed.')
      const res = await db.execute({ sql: 'DELETE FROM member WHERE user_id = ? AND household_id = ?', args: [userId, householdId] })
      return res.rowsAffected > 0
    },

    async leave(userId) {
      const current = await householdOf(userId)
      if (!current) return
      const me = (await members(current)).find((m) => m.userId === userId)
      if (me?.role === 'owner') throw new HouseholdError('owner_leaving', 'The owner cannot leave. Remove the others first.')
      await db.execute({ sql: 'DELETE FROM member WHERE user_id = ?', args: [userId] })
    },

    async forget(userId) {
      const current = await householdOf(userId)
      const statements = FORGET_USER_SQL.map((sql) => ({ sql, args: [userId] }))
      if (current !== undefined) {
        const alone = (await members(current)).every((m) => m.userId === userId)
        if (alone) statements.push(...FORGET_HOUSEHOLD_SQL.map((sql) => ({ sql, args: [current] })))
        else statements.push({ sql: PROMOTE_SUCCESSOR_SQL, args: [current] })
      }
      await db.batch(statements, 'write')
    },

    async putEvents(householdId, events) {
      // Validate everything before writing anything, so a bad item cannot leave a half-saved batch.
      const valid = events.map((e) => BabyEvent.parse(e))
      if (valid.length === 0) return 0
      const at = now()
      const statements = valid.flatMap((e) => [
        { sql: 'UPDATE household SET seq = seq + 1 WHERE id = ?', args: [householdId] },
        {
          sql: `INSERT INTO event (household_id, id, at, body, updated_at, seq)
            SELECT id, ?, ?, ?, ?, seq FROM household WHERE id = ?
            ON CONFLICT (household_id, id) DO UPDATE SET
              at = excluded.at, body = excluded.body, updated_at = excluded.updated_at, seq = excluded.seq
            WHERE event.deleted_at IS NULL`,
          args: [e.id, e.at, JSON.stringify(e), at, householdId],
        },
      ])
      const results = await db.batch(statements, 'write')
      return results.filter((_, i) => i % 2 === 1).reduce((n, r) => n + r.rowsAffected, 0)
    },

    async recentEvents(householdId, fromAt) {
      const { rows } = await db.execute({ sql: RECENT_EVENTS_SQL, args: [householdId, fromAt] })
      return rows.flatMap((r) => parseStoredEvent(text(r.body)) ?? [])
    },

    async deleteEvents(householdId, ids) {
      if (ids.length === 0) return 0
      const at = now()
      const results = await db.batch(
        ids.flatMap((id) => [
          { sql: MARK_EVENT_DELETED_SQL, args: [at, at, householdId, householdId, id] },
          { sql: ADVANCE_SEQ_IF_CHANGED_SQL, args: [householdId] },
        ]),
        'write',
      )
      // Every other result is a delete; the ones between only advance the counter.
      return results.reduce((n, r, i) => (i % 2 === 0 ? n + r.rowsAffected : n), 0)
    },

    async syncSettings(householdId, changes) {
      const valid = changes.map((c) => SettingChange.parse(c))
      const at = now()
      const scalars = valid.filter((c) => !isListKey(c.key))
      if (scalars.length > 0) {
        await db.batch(
          scalars.map((c) => ({ sql: c.onlyIfMissing ? FILL_SETTING_SQL : PUT_SETTING_SQL, args: [householdId, c.key, c.value, at] })),
          'write',
        )
      }
      // Different keys never conflict, so their merges run side by side.
      const lists = valid.filter((c) => isListKey(c.key))
      const merged = await Promise.all(lists.map((c) => mergeListSetting(householdId, c, at)))
      const overLimit = new Set(lists.filter((_, i) => !merged[i]).map((c) => c.key))
      const { rows } = await db.execute({ sql: LIST_HOUSEHOLD_SETTINGS_SQL, args: [householdId] })
      return rows
        .map((r) => ({ key: text(r.key) as SharedSetting['key'], value: text(r.value) }))
        .filter((s) => !overLimit.has(s.key))
    },

    async syncTrackers(householdId, changes) {
      const valid = changes.map((c) => TrackerFieldChange.parse(c))
      if (valid.length > 0) {
        const existing = await db.execute({ sql: LIST_TRACKER_IDS_SQL, args: [householdId] })
        const known = new Set(existing.rows.map((r) => text(r.tracker_id)))
        const accepted: TrackerFieldChange[] = []
        for (const c of valid) {
          if (!known.has(c.trackerId)) {
            if (known.size >= MAX_HOUSEHOLD_TRACKERS) continue
            known.add(c.trackerId)
          }
          accepted.push(c)
        }
        if (accepted.length > 0) {
          const at = now()
          await db.batch(
            accepted.map((c) => ({
              // `measure` is fixed once created, so it is always insert-only.
              sql: c.fill || c.field === 'measure' ? FILL_TRACKER_FIELD_SQL : PUT_TRACKER_FIELD_SQL,
              args: [householdId, c.trackerId, c.field, c.value, at],
            })),
            'write',
          )
        }
      }
      const { rows } = await db.execute({ sql: LIST_TRACKER_FIELDS_SQL, args: [householdId] })
      return rows.map((r) => ({ trackerId: text(r.tracker_id), field: text(r.field) as TrackerField, value: text(r.value) }))
    },

    async syncChildren(householdId, changes) {
      const valid = changes.map((c) => ChildFieldChangeSchema.parse(c))
      if (valid.length > 0) {
        const { accepted, clearPhotos } = planChildChanges(await childFields(householdId), valid)
        const at = now()
        const statements = [
          ...accepted.map((c) => ({
            sql: c.onlyIfMissing ? FILL_CHILD_FIELD_SQL : PUT_CHILD_FIELD_SQL,
            args: [householdId, c.childId, c.field, c.value, at],
          })),
          ...clearPhotos.map((id) => ({ sql: DELETE_CHILD_PHOTO_SQL, args: [householdId, id] })),
        ]
        if (statements.length > 0) await db.batch(statements, 'write')
      }
      return childFields(householdId)
    },

    async getBabyPhoto(householdId) {
      const { rows } = await db.execute({ sql: GET_PHOTO_SQL, args: [householdId] })
      return rows[0] ? text(rows[0].photo) : undefined
    },

    async setBabyPhoto(householdId, photo) {
      const valid = PhotoSetting.parse(photo)
      if (!valid) {
        await db.execute({ sql: DELETE_PHOTO_SQL, args: [householdId] })
        return
      }
      await db.execute({ sql: SET_PHOTO_SQL, args: [householdId, valid, now()] })
    },

    async getNotePhoto(householdId, id) {
      const { rows } = await db.execute({ sql: GET_NOTE_PHOTO_SQL, args: [householdId, NotePhotoId.parse(id)] })
      return rows[0] ? text(rows[0].photo) : undefined
    },

    async putNotePhoto(householdId, id, photo) {
      const valid = { id: NotePhotoId.parse(id), photo: NotePhotoData.parse(photo) }
      if ((await db.execute({ sql: GET_NOTE_PHOTO_SQL, args: [householdId, valid.id] })).rows[0]) return
      const { rows } = await db.execute({ sql: COUNT_NOTE_PHOTOS_SQL, args: [householdId] })
      if (Number(rows[0]?.n ?? 0) >= NOTE_PHOTO_LIMIT) throw new HouseholdError('photo_limit', 'Photo limit reached for this household.')
      await db.execute({ sql: INSERT_NOTE_PHOTO_SQL, args: [householdId, valid.id, valid.photo, now()] })
    },

    async changesSince(householdId, since, limit = 500) {
      const { rows } = await db.execute({
        sql: 'SELECT body, seq, updated_at, deleted_at FROM event WHERE household_id = ? AND seq > ? ORDER BY seq LIMIT ?',
        args: [householdId, since, limit + 1],
      })
      const page = rows.slice(0, limit)
      // A bad stored row is skipped, but the cursor still moves past it so it cannot stall every phone.
      const changes = page.flatMap((r) => {
        const event = parseStoredEvent(text(r.body))
        return event ? [{ event, seq: Number(r.seq), updatedAt: Number(r.updated_at), deleted: r.deleted_at !== null }] : []
      })
      const lastSeq = page.at(-1)?.seq
      return { changes, seq: lastSeq === undefined ? since : Number(lastSeq), more: rows.length > limit, skipped: page.length - changes.length }
    },

    async addFeedback(userId, { title, body }) {
      const at = now()
      const { rowsAffected } = await db.execute({
        sql: INSERT_FEEDBACK_SQL,
        args: [crypto.randomUUID(), userId, title, body, at, at - DAY_MS, FEEDBACK_DAILY_LIMIT],
      })
      return rowsAffected > 0 ? 'saved' : 'too_many'
    },

    async listFeedback(limit) {
      const { rows } = await db.execute({ sql: LIST_FEEDBACK_SQL, args: [limit] })
      return rows.map((r) => ({ id: text(r.id), userId: text(r.user_id), title: text(r.title), body: text(r.body), createdAt: Number(r.created_at) }))
    },

    async putEntitlement(e, purchaseToken) {
      const owner = (await db.execute({ sql: TOKEN_OWNER_SQL, args: [purchaseToken] })).rows[0]
      if (owner && text(owner.user_id) !== e.userId) return 'token_in_use'
      await db.execute({
        sql: UPSERT_ENTITLEMENT_SQL,
        args: [e.userId, e.productId, purchaseToken, e.state, e.expiresAt, e.autoRenewing ? 1 : 0, e.updatedAt, e.source ?? 'play'],
      })
      return 'saved'
    },

    async entitlementsFor(userId) {
      const { rows } = await db.execute({ sql: HOUSEHOLD_ENTITLEMENTS_SQL, args: [userId] })
      return rows.map((r) => ({
        userId: text(r.user_id),
        productId: text(r.product_id),
        state: EntitlementState.parse(r.state),
        expiresAt: Number(r.expires_at),
        autoRenewing: Number(r.auto_renewing) === 1,
        updatedAt: Number(r.updated_at),
        source: EntitlementSource.parse(r.source ?? 'play'),
      }))
    },

    async getStripeCustomer(userId) {
      const row = (await db.execute({ sql: GET_STRIPE_CUSTOMER_SQL, args: [userId] })).rows[0]
      if (!row) return undefined
      return {
        customerId: row.customer_id === null ? null : text(row.customer_id),
        trialUsed: Number(row.trial_used) === 1,
      }
    },

    async upsertStripeCustomer(userId, customerId, trialUsed, updatedAt) {
      await db.execute({
        sql: UPSERT_STRIPE_CUSTOMER_SQL,
        args: [userId, customerId, trialUsed ? 1 : 0, updatedAt],
      })
    },

    async userByStripeCustomer(customerId) {
      const row = (await db.execute({ sql: USER_BY_STRIPE_CUSTOMER_SQL, args: [customerId] })).rows[0]
      return row ? text(row.user_id) : undefined
    },

    async saveGoogleToken(userId, token) {
      await db.execute({
        sql: UPSERT_GOOGLE_TOKEN_SQL,
        args: [userId, token.refreshToken, token.scopes, token.email, now()],
      })
    },

    async getGoogleToken(userId) {
      const row = (await db.execute({ sql: GET_GOOGLE_TOKEN_SQL, args: [userId] })).rows[0]
      if (!row) return undefined
      return {
        refreshToken: text(row.refresh_token),
        scopes: text(row.scopes),
        email: text(row.email),
      }
    },

    async deleteGoogleToken(userId) {
      await db.execute({ sql: DELETE_GOOGLE_TOKEN_SQL, args: [userId] })
    },

    async getGmailConsent(userId) {
      const row = (await db.execute({ sql: GET_GMAIL_CONSENT_SQL, args: [userId] })).rows[0]
      return row ? { version: Number(row.version), agreedAt: Number(row.agreed_at) } : undefined
    },

    async setGmailConsent(userId, version) {
      await db.execute({ sql: UPSERT_GMAIL_CONSENT_SQL, args: [userId, version, now()] })
    },

    async removeGmailConsent(userId) {
      await db.execute({ sql: DELETE_GMAIL_CONSENT_SQL, args: [userId] })
    },
  }
}
