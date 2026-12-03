import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SHARED_KEYS } from './sharedSettings'
import { SqliteEventStore } from './store'
import { type Call, syncOnce } from './sync'

describe('syncOnce settings compatibility', () => {
  it('sends all known shared keys when calling syncSettings', async () => {
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const seen: { op: string; body: unknown }[] = []
    const call: Call = async (op, body) => {
      seen.push({ op, body })
      if (op === 'pullChanges') return { household: 'h1', changes: [], seq: 0, more: false }
      if (op === 'syncSettings') return { household: 'h1', settings: [] }
      throw new Error(`unexpected ${op}`)
    }

    await syncOnce(store, call)
    expect(seen.find((c) => c.op === 'syncSettings')?.body).toEqual({ changes: [], keys: [...SHARED_KEYS] })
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
      throw new Error(`unexpected ${op}`)
    }

    const res = await syncOnce(store, call)
    expect(res.settingsChanged).toBe(true)
    expect(store.setting('dayStart')).toBe('06:30')
    expect(store.setting('futureSetting')).toBeUndefined()
  })

  it('fails fast on a malformed known setting without mutating local state', async () => {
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
      throw new Error(`unexpected ${op}`)
    }

    await expect(syncOnce(store, call)).rejects.toThrow()
    // Neither the valid sibling setting nor the outgoing pending change was mutated.
    expect(store.setting('nightStart')).toBe('19:00')
    expect((await store.pendingSettings()).changes).toEqual([{ key: 'baby', value: 'Lily', onlyIfMissing: false }])
  })
})
