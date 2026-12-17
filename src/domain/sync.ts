import { z } from 'zod'
import { BUILD_LABEL } from '../buildInfo'
import { BabyEvent } from './events'
import { isSharedKey, SHARED_KEYS, SharedSetting } from './sharedSettings'
import type { SqliteEventStore } from './store'
import { TRACKER_FIELDS, type TrackerFieldRow } from './trackerSync.model'
import { CHILD_FIELDS, type ChildFieldChange, type ChildFieldRow } from './childSync.model'
import type { SyncPosition, SyncProgress, SyncResult } from './sync.model'

// Everything from the server is checked before it touches the phone's database.
// `rejected` is missing from servers deployed before it existed; they fail the whole batch instead.
const PushResponse = z.object({
  household: z.string().min(1),
  stored: z.number().int(),
  removed: z.number().int(),
  rejected: z.array(z.string()).default([]),
})
const PullResponse = z.object({
  household: z.string().min(1),
  // Each change is checked on its own below, so one unknown event cannot stop the whole pull.
  changes: z.array(z.unknown()),
  seq: z.number().int().nonnegative(),
  more: z.boolean(),
  // Stored rows the server could not read and stepped past; missing from servers deployed before it existed.
  skipped: z.number().int().nonnegative().default(0),
})

const SettingsResponse = z.object({
  household: z.string().min(1),
  settings: z.array(z.object({ key: z.string(), value: z.string() })),
})
const isKnownTrackerRow = (row: { trackerId: string; field: string; value: string }): row is TrackerFieldRow =>
  (TRACKER_FIELDS as readonly string[]).includes(row.field)
const BabyPhotoResponse = z.object({ photo: z.string() })
const TrackersResponse = z.object({
  household: z.string().min(1),
  // Field names are read leniently: rows a newer server sends for fields this app does not know are dropped, not fatal.
  fields: z.array(z.object({ trackerId: z.string().min(1), field: z.string(), value: z.string() })),
})

const ChildrenResponse = z.object({
  household: z.string().min(1),
  // Read leniently: a row for a field this app does not know is dropped by applyRemoteChildren's own checks.
  fields: z.array(z.object({ childId: z.string().min(1), field: z.string(), value: z.string() })),
})
const isKnownChildRow = (row: { childId: string; field: string; value: string }): row is ChildFieldRow =>
  (CHILD_FIELDS as readonly string[]).includes(row.field)

/** One backend call by operation id; throws when the server says no. */
export type Call = (operationId: string, body: unknown) => Promise<unknown>

const PulledChange = z.object({ event: BabyEvent, seq: z.number().int(), updatedAt: z.number().int(), deleted: z.boolean() })

const BATCH = 200
// Asking from past any real cursor returns no changes, only which household the server puts this phone in.
const PROBE_SINCE = Number.MAX_SAFE_INTEGER
// A guard against a server that never says "no more", not a limit anyone should reach.
const MAX_ROUNDS = 100

const CHILD_SYNC_UNAVAILABLE_MESSAGE = 'Baby sync is not available on this server'

class HouseholdChanged extends Error {}
/** The server could not take part in baby sync (an older server, a stub, or an answer this app cannot read). */
class ChildSyncUnavailable extends Error {
  readonly reason: unknown
  constructor(reason: unknown) {
    super(CHILD_SYNC_UNAVAILABLE_MESSAGE)
    this.reason = reason
  }
}

interface State {
  household: string | undefined
  seq: number
  /** Diagnostics only: ids uploaded in this run, so their echo from the server is not counted as news. */
  sentIds: Set<string>
  /** Ids the server refused in this run. */
  rejected: Set<string>
  /** Queued rows the phone could not read on its last outbox pass. */
  unreadable: number
  unreadableIds: string[]
  /** Pulled changes this run could not read, on the phone or on the server. */
  skipped: number
  fromOthers: number
  progress: SyncProgress
}

export function newSyncProgress(): SyncProgress {
  return { pulled: 0, settingsChanged: false, householdMoved: false }
}

/** True when the screen should read the database again, even if the run itself failed. */
export function hasSyncChanges(progress: SyncProgress): boolean {
  return progress.pulled > 0 || progress.settingsChanged || progress.householdMoved
}

/** The first answer names the phone's household; a different one later means it was moved. */
async function adopt(store: SqliteEventStore, state: State, answered: string): Promise<void> {
  if (answered === state.household) return
  if (state.household === undefined) {
    state.household = answered
    await store.setSyncState(answered, state.seq)
    await store.offerSettings()
    return
  }
  // Set first: even a reset that fails partway has changed what the screen shows.
  state.progress.householdMoved = true
  await store.resetSync(answered)
  throw new HouseholdChanged()
}

// Each round needs the one before it to have finished, so these recurse instead of running side by side.
async function push(store: SqliteEventStore, call: Call, state: State, rounds = MAX_ROUNDS): Promise<number> {
  // Rejected ids are skipped for the rest of this run, so they cannot be resent in a loop; they stay queued.
  const batch = await store.pending(BATCH, state.rejected)
  state.unreadable = batch.unreadable
  state.unreadableIds = batch.unreadableIds
  if (batch.sent.length === 0) return 0
  const res = PushResponse.parse(await call('pushChanges', { events: batch.events, deleted: batch.deleted }))
  await adopt(store, state, res.household)
  for (const id of res.rejected) state.rejected.add(id)
  const accepted = batch.sent.filter(({ id }) => !state.rejected.has(id))
  await store.markSynced(accepted)
  for (const { id } of accepted) state.sentIds.add(id)
  return accepted.length + (rounds > 1 ? await push(store, call, state, rounds - 1) : 0)
}

/**
 * Goes back to change 0 when a different build may read what an older one skipped, or when a held-back row whose
 * remote change was skipped has cleared. Only the cursor moves: nothing is dropped or queued again.
 */
async function rewindIfDue(store: SqliteEventStore, state: State, build: string): Promise<void> {
  const marker = await store.repullMarker()
  const buildChanged = marker.build !== undefined && marker.build !== build
  const stillQueued = buildChanged ? [] : await keepQueued(store, marker.ids)
  if (!buildChanged && stillQueued.length === marker.ids.length) return
  state.seq = 0
  // The cursor is saved before the marker is cleared, so a crash in between still re-pulls.
  if (state.household !== undefined) await store.setSyncState(state.household, 0)
  await store.setRepullMarker({ build: buildChanged ? undefined : marker.build, ids: stillQueued })
}

async function keepQueued(store: SqliteEventStore, ids: string[]): Promise<string[]> {
  const pending = await Promise.all(ids.map((id) => store.isPending(id)))
  return ids.filter((_, i) => pending[i])
}

/** Saved before the cursor moves past the skipped changes, so they can be fetched again later. */
async function markSkipped(store: SqliteEventStore, build: string, skipped: number, blocked: string[]): Promise<void> {
  if (skipped === 0 && blocked.length === 0) return
  const marker = await store.repullMarker()
  await store.setRepullMarker({ build: skipped > 0 ? build : marker.build, ids: [...new Set([...marker.ids, ...blocked])] })
}

async function pull(store: SqliteEventStore, call: Call, state: State, build: string, rounds = MAX_ROUNDS): Promise<number> {
  const res = PullResponse.parse(await call('pullChanges', { since: state.seq }))
  await adopt(store, state, res.household)
  const changes = res.changes.flatMap((c) => {
    const parsed = PulledChange.safeParse(c)
    return parsed.success ? [parsed.data] : []
  })
  const skipped = res.changes.length - changes.length + res.skipped
  state.skipped += skipped
  // A held-back row keeps applyRemote from taking the remote change, and the cursor is about to move past it.
  const held = new Set([...state.rejected, ...state.unreadableIds])
  await markSkipped(store, build, skipped, changes.filter((c) => held.has(c.event.id)).map((c) => c.event.id))
  const applied = await store.applyRemote(changes)
  state.progress.pulled += applied
  state.fromOthers += changes.filter((c) => !state.sentIds.has(c.event.id)).length
  state.seq = res.seq
  await store.setSyncState(res.household, state.seq)
  return applied + (res.more && rounds > 1 ? await pull(store, call, state, build, rounds - 1) : 0)
}

const householdHint = (state: State) => (state.household ? { household: state.household } : {})

/**
 * One request: send a batch, confirm what the server stored, apply the household's rows. Every sent id joins `handled`,
 * so no baby is sent twice in a run; ids with a field the server did not store also join `refused`.
 */
async function childRound(store: SqliteEventStore, call: Call, state: State, handled: Set<string>, refused: Set<string>): Promise<ChildFieldChange[]> {
  const sent = await store.pendingChildChanges(handled)
  const answer = await call('syncChildren', { changes: sent, ...householdHint(state) }).catch((err: unknown) => {
    throw new ChildSyncUnavailable(err)
  })
  const parsed = ChildrenResponse.safeParse(answer)
  if (!parsed.success) throw new ChildSyncUnavailable(parsed.error)
  const res = parsed.data
  await adopt(store, state, res.household)
  const rows = res.fields.filter(isKnownChildRow)
  // Confirm and apply both run before the flag is set, so a value only confirm replaced is still reported.
  const confirmed = await store.confirmChildren(sent, rows)
  const applied = await store.applyRemoteChildren(rows)
  if (confirmed || applied) state.progress.settingsChanged = true
  const stored = new Set(rows.map((r) => `${r.childId}/${r.field}`))
  for (const c of sent) {
    handled.add(c.childId)
    if (!stored.has(`${c.childId}/${c.field}`)) refused.add(c.childId)
  }
  return sent
}

/**
 * Best effort, like trackers: an older server or a stub without syncChildren holds the babies back instead of failing.
 * The first round runs even with nothing to send, to receive the other phones' babies. A round that sends nothing new
 * ends the loop, and refused babies are skipped for the rest of the run so they cannot starve later ones.
 */
async function syncChildren(store: SqliteEventStore, call: Call, state: State): Promise<number> {
  const handled = new Set<string>()
  const refused = new Set<string>()
  // Each round needs the one before it, so it recurses like push.
  const rounds = async (left: number): Promise<void> => {
    if ((await childRound(store, call, state, handled, refused)).length > 0 && left > 1) await rounds(left - 1)
  }
  try {
    await rounds(MAX_ROUNDS)
  } catch (err) {
    // Only the server side is best effort; a local database error or a household move still ends the run.
    if (!(err instanceof ChildSyncUnavailable)) throw err
    // Like trackers: every baby still waiting is reported as held back.
    return new Set((await store.pendingChildChanges()).map((c) => c.childId)).size
  }
  return refused.size
}

async function run(store: SqliteEventStore, call: Call, progress: SyncProgress, build: string): Promise<SyncResult> {
  const state: State = {
    ...(await store.syncState()),
    sentIds: new Set(),
    rejected: new Set(),
    unreadable: 0,
    unreadableIds: [],
    skipped: 0,
    fromOthers: 0,
    progress,
  }
  // Detect a household move before uploading, so nothing from the old family reaches the new one.
  if (state.household !== undefined) {
    await adopt(store, state, PullResponse.parse(await call('pullChanges', { since: PROBE_SINCE })).household)
  }
  const pushed = await push(store, call, state)
  await rewindIfDue(store, state, build)
  const pulled = await pull(store, call, state, build)

  const outgoing = await store.pendingSettings()
  const settings = SettingsResponse.parse(
    await call('syncSettings', { changes: outgoing.changes, keys: [...SHARED_KEYS], ...(state.household ? { household: state.household } : {}) }),
  )
  // Parse reply items one by one: a bad or unknown item is skipped, the rest still apply.
  const known = settings.settings.flatMap((s) => {
    const parsed = SharedSetting.safeParse(s)
    return parsed.success && isSharedKey(parsed.data.key) ? [parsed.data] : []
  })
  await adopt(store, state, settings.household)
  // A sent key the reply leaves out (a merged list over the cap) was not stored, so it stays dirty with its old base.
  const answered = new Set<string>(known.map((s) => s.key))
  await store.markSettingsSynced(outgoing.sent.filter((s) => answered.has(s.key)))
  const settingsChanged = await store.applyRemoteSettings(known)
  progress.settingsChanged ||= settingsChanged

  const dirtyPhoto = await store.pendingBabyPhoto()
  if (dirtyPhoto !== undefined) {
    await call('setBabyPhoto', { photo: dirtyPhoto })
    await store.markBabyPhotoSynced()
  }
  const remotePhoto = BabyPhotoResponse.parse(await call('getBabyPhoto', {}))
  if (remotePhoto.photo === '') {
    const offer = await store.offerBabyPhoto()
    if (offer !== undefined) {
      await call('setBabyPhoto', { photo: offer })
      await store.markBabyPhotoSynced()
    } else if (await store.applyRemoteBabyPhoto(remotePhoto.photo)) {
      progress.settingsChanged = true
    }
  } else if (await store.applyRemoteBabyPhoto(remotePhoto.photo)) {
    progress.settingsChanged = true
  }
  const trackerChanges = await store.pendingTrackerChanges()
  let trackersHeldBack = 0
  try {
    const trackers = TrackersResponse.parse(
      await call('syncTrackers', { changes: trackerChanges, ...(state.household ? { household: state.household } : {}) }),
    )
    await adopt(store, state, trackers.household)
    await store.markTrackerChangesSynced(trackerChanges)
    if (await store.applyRemoteTrackerFields(trackers.fields.filter(isKnownTrackerRow))) progress.settingsChanged = true
  } catch {
    // Tracker sync is the last step and best effort: an older server (404, or 400 for a field it does not know) or a stub
    // without syncTrackers must not fail the whole run. The changes stay dirty and are reported as held back.
    trackersHeldBack = trackerChanges.length
  }
  const childrenHeldBack = await syncChildren(store, call, state)

  const waiting = await store.pendingCount()
  const heldBack = state.rejected.size + state.unreadable + trackersHeldBack + childrenHeldBack
  return { pushed, pulled, fromOthers: state.fromOthers, settingsChanged: progress.settingsChanged, heldBack, skipped: state.skipped, waiting, seq: state.seq, household: state.household }
}

/** The waiting count and stored position, for showing after a failed run; undefined if even that cannot be read. */
export async function readSyncPosition(store: Pick<SqliteEventStore, 'pendingCount' | 'syncState'>): Promise<SyncPosition | undefined> {
  try {
    const { household, seq } = await store.syncState()
    return { waiting: await store.pendingCount(), seq, household }
  } catch {
    return undefined
  }
}

/**
 * Sends this phone's unsent changes, then fetches what other phones changed. Safe to run any time and as often as
 * wanted: both directions are idempotent, and an interrupted run resumes where it stopped. If the phone turns out to
 * be in a different household than last time (joined, left, removed), everything on it is queued for the new one and
 * the run starts again once. `progress` collects what changed on the phone across both attempts, even when one throws.
 */
export async function syncOnce(
  store: SqliteEventStore,
  call: Call,
  progress: SyncProgress = newSyncProgress(),
  build: string = BUILD_LABEL,
): Promise<SyncResult> {
  try {
    return await run(store, call, progress, build)
  } catch (err) {
    if (!(err instanceof HouseholdChanged)) throw err
  }
  return run(store, call, progress, build)
}
