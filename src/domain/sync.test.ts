import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SHARED_KEYS } from './sharedSettings'
import { SqliteEventStore } from './store'
import { type Call, hasSyncChanges, newSyncProgress, readSyncPosition, syncOnce } from './sync'

describe('syncOnce diagnostics', () => {
  it('returns what it sent, received, what came from others, what still waits, the position and the household', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const mine = await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    const remote = { id: 'r1', kind: 'diaper', at: 200_000, contents: 'dirty', loggedBy: 'mum' }
    const call: Call = async (op) => {
      if (op === 'pushChanges') return { household: 'abcdef123', stored: 1, removed: 0 }
      if (op === 'pullChanges') {
        // The server echoes this phone's own upload back alongside the other phone's entry.
        const changes = [mine, remote].map((event, i) => ({ event, seq: 6 + i, updatedAt: 1, deleted: false }))
        return { household: 'abcdef123', changes, seq: 7, more: false }
      }
      if (op === 'syncSettings') return { household: 'abcdef123', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }

    const res = await syncOnce(store, call)
    expect(res).toMatchObject({ pushed: 1, pulled: 2, fromOthers: 1, waiting: 0, seq: 7, household: 'abcdef123' })
  })

  it('reads the waiting count and stored position after a failed sync', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSyncState('h1', 3)
    await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    const failing: Call = async () => {
      throw new Error('offline')
    }

    await expect(syncOnce(store, failing)).rejects.toThrow('offline')
    expect(await readSyncPosition(store)).toEqual({ waiting: 1, seq: 3, household: 'h1' })
  })

  it('reads no position rather than throwing when the database fails', async () => {
    const broken = { pendingCount: () => Promise.reject(new Error('db')), syncState: () => Promise.reject(new Error('db')) }
    expect(await readSyncPosition(broken)).toBeUndefined()
  })
})

describe('syncOnce with bad data', () => {
  const ok = (op: string, extra: Record<string, unknown> = {}) => {
    if (op === 'pushChanges') return { household: 'h1', stored: 1, removed: 0, ...extra }
    if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 3, more: false }
    if (op === 'syncSettings') return { household: 'h1', settings: [] }
    if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
  }

  it('applies the good pulled changes, skips an unknown one and still advances', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const good = { id: 'r1', kind: 'diaper', at: 200_000, contents: 'dirty', loggedBy: 'mum' }
    const call: Call = async (op) =>
      op === 'pullChanges'
        ? {
            household: 'h1',
            changes: [
              { event: { id: 'u1', kind: 'rocket', at: 1 }, seq: 8, updatedAt: 1, deleted: false },
              { event: good, seq: 9, updatedAt: 1, deleted: false },
            ],
            seq: 9,
            more: false,
          }
        : ok(op)

    const res = await syncOnce(store, call)
    expect(res).toMatchObject({ pulled: 1, seq: 9 })
    expect(store.list().map((e) => e.id)).toEqual(['r1'])
  })

  it('asks which household it is in before uploading anything', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSyncState('h1', 3)
    await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    const calls: { op: string; body: unknown }[] = []
    const call: Call = async (op, body) => {
      calls.push({ op, body })
      return ok(op)
    }

    await syncOnce(store, call)
    expect(calls[0]).toEqual({ op: 'pullChanges', body: { since: Number.MAX_SAFE_INTEGER } })
    expect(calls.findIndex((c) => c.op === 'pushChanges')).toBeGreaterThan(0)
  })

  it('keeps events the server rejected queued, counts them held back and does not resend them in the same run', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const bad = await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    await store.append({ kind: 'diaper', at: 3_700_000, contents: 'dirty' }, 'dad')
    let pushes = 0
    const call: Call = async (op) => {
      if (op === 'pushChanges') pushes += 1
      return ok(op, { rejected: [bad.id] })
    }

    const res = await syncOnce(store, call)
    expect(pushes).toBe(1)
    expect(res).toMatchObject({ pushed: 1, heldBack: 1, waiting: 1 })
  })

  it('still works with an old server that does not report rejected ids', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    const res = await syncOnce(store, async (op) => ok(op))
    expect(res).toMatchObject({ pushed: 1, heldBack: 0, waiting: 0 })
  })
})

describe('syncOnce progress', () => {
  it('reports pulled changes even when syncSettings fails afterwards', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const remote = { id: 'r1', kind: 'diaper', at: 200_000, contents: 'dirty', loggedBy: 'mum' }
    const call: Call = async (op) => {
      if (op === 'pullChanges') return { household: 'h1', changes: [{ event: remote, seq: 1, updatedAt: 1, deleted: false }], seq: 1, more: false }
      throw new Error('settings down')
    }
    const progress = newSyncProgress()

    await expect(syncOnce(store, call, progress)).rejects.toThrow('settings down')
    expect(progress.pulled).toBe(1)
    expect(hasSyncChanges(progress)).toBe(true)
  })

  it('reports a household move even when the rerun brings nothing', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSyncState('old', 5)
    const call: Call = async (op) => {
      if (op === 'pullChanges') return { household: 'new', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') return { household: 'new', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }
    const progress = newSyncProgress()

    const res = await syncOnce(store, call, progress)
    expect(res.pulled).toBe(0)
    expect(progress.householdMoved).toBe(true)
    expect(hasSyncChanges(progress)).toBe(true)
  })
})

describe('syncOnce settings compatibility', () => {
  it('sends all known shared keys when calling syncSettings', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const seen: { op: string; body: unknown }[] = []
    const call: Call = async (op, body) => {
      seen.push({ op, body })
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }

    await syncOnce(store, call)
    expect(seen.find((c) => c.op === 'syncSettings')?.body).toEqual({ changes: [], keys: [...SHARED_KEYS], household: 'h1' })
  })

  it('ignores unknown keys returned by the server while applying known ones', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const call: Call = async (op) => {
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') {
        return {
          household: 'h1',
          settings: [
            { key: 'dayStart', value: '06:30' },
            { key: 'futureSetting', value: 'anything' },
          ],
        }
      }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }

    const res = await syncOnce(store, call)
    expect(res.settingsChanged).toBe(true)
    expect(store.setting('dayStart')).toBe('06:30')
    expect(store.setting('futureSetting')).toBeUndefined()
  })

  it('skips a malformed reply item, applies the rest, and keeps a sent key the reply omits dirty', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSyncState('h1', 0)
    await store.setSetting('baby', 'Lily')
    const call: Call = async (op) => {
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') {
        return {
          household: 'h1',
          settings: [
            { key: 'nightStart', value: '20:00' },
            { key: 'dayStart', value: '25:00' },
          ],
        }
      }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }

    await syncOnce(store, call)
    expect(store.setting('nightStart')).toBe('20:00')
    expect(store.setting('dayStart')).not.toBe('25:00')
    // baby was sent but the reply left it out, so it goes up again.
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'baby', value: 'Lily', onlyIfMissing: false }])
  })

  it('keeps an omitted list dirty with its old base', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.addOption('amountsOz', '9')
    const call: Call = async (op) => {
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }
    await syncOnce(store, call)
    expect(await store.getSetting('base.list.amountsOz')).toBeUndefined()
    expect((await store.pendingSettings()).changes[0]).toMatchObject({ key: 'list.amountsOz', base: '[]' })
  })

  it('applies a reply list and reports settings changed', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const call: Call = async (op) => {
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [{ key: 'list.amountsOz', value: '["3","5"]' }] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }
    expect((await syncOnce(store, call)).settingsChanged).toBe(true)
    expect(store.options('amountsOz')).toEqual(['3', '5'])
  })
})

describe('syncOnce re-pull after skipped changes', () => {
  type Change = { event: Record<string, unknown>; seq: number; updatedAt: number; deleted: boolean }
  const fakeServer = (log: Change[], opts: { rejected?: string[]; skipped?: number } = {}) => {
    const sinces: number[] = []
    const call: Call = async (op, body) => {
      if (op === 'pushChanges') return { household: 'h1', stored: 0, removed: 0, rejected: opts.rejected ?? [] }
      if (op === 'pullChanges') {
        const since = (body as { since: number }).since
        if (since !== Number.MAX_SAFE_INTEGER) sinces.push(since)
        const changes = log.filter((c) => c.seq > since)
        const seq = Math.max(since === Number.MAX_SAFE_INTEGER ? 0 : since, ...log.map((c) => c.seq))
        return { household: 'h1', changes, seq, more: false, skipped: since === 0 ? (opts.skipped ?? 0) : 0 }
      }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      throw new Error(`unexpected ${op}`)
    }
    return { call, sinces }
  }

  it('fetches a skipped entry again once the app runs a different build', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const log: Change[] = [{ event: { id: 'r1', kind: 'rocket', at: 1 }, seq: 5, updatedAt: 1, deleted: false }]
    const { call, sinces } = fakeServer(log)
    expect(await syncOnce(store, call, newSyncProgress(), 'v1')).toMatchObject({ pulled: 0, skipped: 1, seq: 5 })
    await syncOnce(store, call, newSyncProgress(), 'v1')
    expect(sinces).toEqual([0, 5])
    // The new build can read the entry the old one skipped.
    log[0] = { ...log[0], event: { id: 'r1', kind: 'diaper', at: 200_000, contents: 'wet', loggedBy: 'mum' } }
    expect(await syncOnce(store, call, newSyncProgress(), 'v2')).toMatchObject({ pulled: 1, seq: 5 })
    expect(store.list().map((e) => e.id)).toEqual(['r1'])
    await syncOnce(store, call, newSyncProgress(), 'v2')
    expect(sinces).toEqual([0, 5, 0, 5])
  })

  it('re-pulls from the start on a new build when the server skipped rows', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const { call, sinces } = fakeServer([{ event: { id: 'r1', kind: 'diaper', at: 200_000, contents: 'wet', loggedBy: 'mum' }, seq: 5, updatedAt: 1, deleted: false }], { skipped: 2 })
    expect(await syncOnce(store, call, newSyncProgress(), 'v1')).toMatchObject({ skipped: 2 })
    await syncOnce(store, call, newSyncProgress(), 'v2')
    expect(sinces).toEqual([0, 0])
  })

  it('applies a remote delete of a held-back entry once its row clears', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const mine = await store.append({ kind: 'diaper', at: 100_000, contents: 'wet' }, 'dad')
    const log: Change[] = [{ event: { ...mine }, seq: 4, updatedAt: 1, deleted: true }]
    const first = fakeServer(log, { rejected: [mine.id] })
    expect(await syncOnce(store, first.call, newSyncProgress(), 'v1')).toMatchObject({ heldBack: 1, seq: 4 })
    expect(store.list().map((e) => e.id)).toEqual([mine.id])
    // The server takes the row this time, so it is no longer held back.
    const second = fakeServer(log)
    await syncOnce(store, second.call, newSyncProgress(), 'v1')
    expect(second.sinces).toEqual([0])
    expect(store.list()).toEqual([])
  })

  it('keeps the cursor when nothing was skipped', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const { call, sinces } = fakeServer([{ event: { id: 'r1', kind: 'diaper', at: 200_000, contents: 'wet', loggedBy: 'mum' }, seq: 5, updatedAt: 1, deleted: false }])
    await syncOnce(store, call, newSyncProgress(), 'v1')
    await syncOnce(store, call, newSyncProgress(), 'v2')
    expect(sinces).toEqual([0, 5])
  })
})

describe('babyPhoto sync', () => {
  const PHOTO_A = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  const PHOTO_B = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=='

  it('keeps and offers an existing babyPhoto that has no dirty flag when the server is empty', async () => {
    const db = new NodeSqlDriver()
    const before = await SqliteEventStore.open(db)
    await before.setSetting('babyPhoto', PHOTO_A)
    await db.exec("DELETE FROM settings WHERE key = 'babyPhotoDirty'")
    const store = await SqliteEventStore.open(db)

    let uploaded: string | undefined
    const call: Call = async (op, body) => {
      if (op === 'pushChanges') return { household: 'h1', stored: 0, removed: 0 }
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 1, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      if (op === 'getBabyPhoto') return { photo: uploaded ?? '' }
      if (op === 'setBabyPhoto') {
        uploaded = (body as { photo: string }).photo
        return {}
      }
      throw new Error(`unexpected ${op}`)
    }

    await syncOnce(store, call)
    expect(uploaded).toBe(PHOTO_A)
    expect(await store.getSetting('babyPhoto')).toBe(PHOTO_A)
  })

  it('offers an existing babyPhoto after resetSync when the new household has none, and adopts when it does', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    await store.setSetting('babyPhoto', PHOTO_A)
    await store.markBabyPhotoSynced()
    await store.resetSync('h2')

    let serverPhoto = ''
    const call: Call = async (op, body) => {
      if (op === 'pushChanges') return { household: 'h2', stored: 0, removed: 0 }
      if (op === 'pullChanges') return { household: 'h2', changes: [], seq: 1, more: false }
      if (op === 'syncSettings') return { household: 'h2', settings: [] }
      if (op === 'getBabyPhoto') return { photo: serverPhoto }
      if (op === 'setBabyPhoto') {
        serverPhoto = (body as { photo: string }).photo
        return {}
      }
      throw new Error(`unexpected ${op}`)
    }

    await syncOnce(store, call)
    expect(serverPhoto).toBe(PHOTO_A)
    expect(await store.getSetting('babyPhoto')).toBe(PHOTO_A)

    // When the new household already has a photo, resetSync adopts it instead of overwriting.
    await store.resetSync('h3')
    serverPhoto = PHOTO_B
    await syncOnce(store, call)
    expect(await store.getSetting('babyPhoto')).toBe(PHOTO_B)
  })
})

describe('track event compatibility across app/server versions', () => {
  it('skips an unknown future event on an older build and re-fetches once the build updates', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const trackRemote = {
      id: 'tr1',
      kind: 'track',
      at: 200_000,
      loggedBy: 'Mom',
      trackerId: 'books',
      label: 'Books',
      measure: 'count',
      value: 1,
    }
    const callForOld = (op: string) => {
      if (op === 'pullChanges') {
        return Promise.resolve({
          household: 'h1',
          changes: [{ event: { id: 'future1', kind: 'future-kind', at: 150_000, loggedBy: 'Mom' }, seq: 5, updatedAt: 1, deleted: false }],
          seq: 5,
          more: false,
        })
      }
      if (op === 'pushChanges') return Promise.resolve({ household: 'h1', stored: 0, removed: 0 })
      if (op === 'syncSettings') return Promise.resolve({ household: 'h1', settings: [] })
      if (op === 'getBabyPhoto') return Promise.resolve({ photo: '' })
      return Promise.resolve({ household: 'h1', fields: [] })
    }

    const first = await syncOnce(store, callForOld, newSyncProgress(), '1.0.0')
    expect(first.skipped).toBe(1)
    expect(first.seq).toBe(5)

    // After the app updates to a build that knows the event, sync rewinds to seq 0 and pulls trackRemote.
    const seenSince: number[] = []
    const callForNew: Call = async (op, body) => {
      if (op === 'pullChanges') {
        const { since } = body as { since: number }
        seenSince.push(since)
        if (since === 0) {
          return {
            household: 'h1',
            changes: [{ event: trackRemote, seq: 6, updatedAt: 1, deleted: false }],
            seq: 6,
            more: false,
          }
        }
        return { household: 'h1', changes: [], seq: 6, more: false }
      }
      return callForOld(op)
    }

    const second = await syncOnce(store, callForNew, newSyncProgress(), '1.1.0')
    expect(seenSince).toContain(0)
    expect(second.pulled).toBe(1)
    expect(store.list().map((e) => e.id)).toEqual(['tr1'])
  })

  it('leaves a track event queued when an older server rejects it', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const entry = await store.append(
      { kind: 'track', at: 100_000, trackerId: 'vitd', label: 'Vitamin D', measure: 'done', value: 1 },
      'Dad',
    )
    const call: Call = async (op) => {
      if (op === 'pushChanges') return { household: 'h1', stored: 0, removed: 0, rejected: [entry.id] }
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 1, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      if (op === 'getBabyPhoto') return { photo: '' }
      return { household: 'h1', fields: [] }
    }

    const res = await syncOnce(store, call)
    expect(res.pushed).toBe(0)
    expect(res.waiting).toBe(1)
  })
})
