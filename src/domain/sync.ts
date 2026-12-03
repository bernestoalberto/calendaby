import { z } from 'zod'
import { BabyEvent } from './events'
import { isSharedKey, SHARED_KEYS, SharedSetting } from './sharedSettings'
import type { SqliteEventStore } from './store'
import type { SyncPosition, SyncResult } from './sync.model'

// Everything from the server is checked before it touches the phone's database.
const PushResponse = z.object({ household: z.string().min(1), stored: z.number().int(), removed: z.number().int() })
const PullResponse = z.object({
  household: z.string().min(1),
  changes: z.array(z.object({ event: BabyEvent, seq: z.number().int(), updatedAt: z.number().int(), deleted: z.boolean() })),
  seq: z.number().int().nonnegative(),
  more: z.boolean(),
})

const SettingsResponse = z.object({
  household: z.string().min(1),
  settings: z.array(z.object({ key: z.string(), value: z.string() })),
})

/** One backend call by operation id; throws when the server says no. */
export type Call = (operationId: string, body: unknown) => Promise<unknown>

const BATCH = 200
// A guard against a server that never says "no more", not a limit anyone should reach.
const MAX_ROUNDS = 100

class HouseholdChanged extends Error {}

interface State {
  household: string | undefined
  seq: number
  /** Diagnostics only: ids uploaded in this run, so their echo from the server is not counted as news. */
  sentIds: Set<string>
  fromOthers: number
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
  await store.resetSync(answered)
  throw new HouseholdChanged()
}

// Each round needs the one before it to have finished, so these recurse instead of running side by side.
async function push(store: SqliteEventStore, call: Call, state: State, rounds = MAX_ROUNDS): Promise<number> {
  const batch = await store.pending(BATCH)
  if (batch.sent.length === 0) return 0
  const res = PushResponse.parse(await call('pushChanges', { events: batch.events, deleted: batch.deleted }))
  await adopt(store, state, res.household)
  await store.markSynced(batch.sent)
  for (const { id } of batch.sent) state.sentIds.add(id)
  return batch.sent.length + (rounds > 1 ? await push(store, call, state, rounds - 1) : 0)
}

async function pull(store: SqliteEventStore, call: Call, state: State, rounds = MAX_ROUNDS): Promise<number> {
  const res = PullResponse.parse(await call('pullChanges', { since: state.seq }))
  await adopt(store, state, res.household)
  const applied = await store.applyRemote(res.changes)
  state.fromOthers += res.changes.filter((c) => !state.sentIds.has(c.event.id)).length
  state.seq = res.seq
  await store.setSyncState(res.household, state.seq)
  return applied + (res.more && rounds > 1 ? await pull(store, call, state, rounds - 1) : 0)
}

async function run(store: SqliteEventStore, call: Call): Promise<SyncResult> {
  const state: State = { ...(await store.syncState()), sentIds: new Set(), fromOthers: 0 }
  const pushed = await push(store, call, state)
  const pulled = await pull(store, call, state)

  const outgoing = await store.pendingSettings()
  const settings = SettingsResponse.parse(await call('syncSettings', { changes: outgoing.changes, keys: [...SHARED_KEYS] }))
  // Validate every known setting before mutating local state so a malformed server reply fails cleanly; ignore unknown keys.
  const known = settings.settings.filter((s) => isSharedKey(s.key)).map((s) => SharedSetting.parse(s))
  await adopt(store, state, settings.household)
  await store.markSettingsSynced(outgoing.sent)
  const settingsChanged = await store.applyRemoteSettings(known)
  const waiting = await store.pendingCount()
  return { pushed, pulled, fromOthers: state.fromOthers, settingsChanged, waiting, seq: state.seq, household: state.household }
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
 * the run starts again once.
 */
export async function syncOnce(store: SqliteEventStore, call: Call): Promise<SyncResult> {
  try {
    return await run(store, call)
  } catch (err) {
    if (!(err instanceof HouseholdChanged)) throw err
  }
  return run(store, call)
}
