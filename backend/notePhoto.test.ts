import { beforeEach, describe, expect, it } from 'vitest'
import type { Call } from '../src/domain/sync'
import { createApp } from './app.js'
import { openDb } from './db.js'
import { openShared } from './household.js'

const users: Record<string, string> = { tok_mom: 'user_mom', tok_dad: 'user_dad', tok_gran: 'user_gran' }
const verify = async (token: string) => users[token] ?? null
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=='
const ID = 'a1b2c3d4e5f60718293a4b5c6d7e8f90'

let app: ReturnType<typeof createApp>

beforeEach(async () => {
  const shared = await openShared({ url: ':memory:' })
  app = createApp(openDb(':memory:'), { verify, shared: async () => shared })
})

function callAs(token: string): Call {
  return async (op, body) => {
    const res = await app.request(`/${op}`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) })
    const json = (await res.json()) as { error?: string }
    if (!res.ok) throw new Error(json.error ?? `Server returned ${res.status}`)
    return json
  }
}

async function join() {
  await callAs('tok_mom')('householdInfo', { name: 'Mom' })
  const { code } = (await callAs('tok_mom')('createInvite', {})) as { code: string }
  await callAs('tok_dad')('joinHousehold', { code, name: 'Dad' })
}

describe('note photos', () => {
  it('keeps a photo for the household and gives it to the other parent', async () => {
    await join()
    await callAs('tok_mom')('putNotePhoto', { id: ID, photo: JPEG })
    expect(await callAs('tok_dad')('getNotePhoto', { id: ID })).toEqual({ photo: JPEG })
  })

  it('never gives a photo to another household and says nothing for an unknown id', async () => {
    await join()
    await callAs('tok_mom')('putNotePhoto', { id: ID, photo: JPEG })
    await callAs('tok_gran')('householdInfo', { name: 'Gran' })
    expect(await callAs('tok_gran')('getNotePhoto', { id: ID })).toEqual({ photo: '' })
    expect(await callAs('tok_mom')('getNotePhoto', { id: 'ffffffffffffffffffffffffffffffff' })).toEqual({ photo: '' })
  })

  it('saving the same id again changes nothing and cannot take over another household photo', async () => {
    await join()
    await callAs('tok_mom')('putNotePhoto', { id: ID, photo: JPEG })
    await callAs('tok_gran')('householdInfo', { name: 'Gran' })
    await callAs('tok_gran')('putNotePhoto', { id: ID, photo: 'data:image/jpeg;base64,AAAA' })
    expect(await callAs('tok_mom')('getNotePhoto', { id: ID })).toEqual({ photo: JPEG })
  })

  it('refuses anything that is not a small JPEG or a plain id', async () => {
    await join()
    await expect(callAs('tok_mom')('putNotePhoto', { id: ID, photo: 'data:image/png;base64,abc' })).rejects.toThrow()
    await expect(callAs('tok_mom')('putNotePhoto', { id: ID, photo: `data:image/jpeg;base64,${'A'.repeat(450_000)}` })).rejects.toThrow()
    await expect(callAs('tok_mom')('putNotePhoto', { id: 'not an id!', photo: JPEG })).rejects.toThrow()
  })

  it('stops at the household limit', async () => {
    await join()
    for (let i = 0; i < 100; i++) await callAs('tok_mom')('putNotePhoto', { id: i.toString(16).padStart(32, '0'), photo: JPEG })
    await expect(callAs('tok_mom')('putNotePhoto', { id: 'e'.repeat(32), photo: JPEG })).rejects.toThrow(/limit/i)
  })

  it('needs sign-in', async () => {
    await expect(callAs('nobody')('getNotePhoto', { id: ID })).rejects.toThrow()
  })
})

describe('note photos between phones', () => {
  it('moves a photo from the phone that took it to the other parent, and the event holds only its id', async () => {
    const { NodeSqlDriver } = await import('../src/db/node-driver.test-util')
    const { SqliteEventStore } = await import('../src/domain/store')
    const { syncOnce } = await import('../src/domain/sync')
    const { syncNotePhotos } = await import('../src/domain/notePhotoSync')
    const mom = await SqliteEventStore.open(new NodeSqlDriver())
    const dad = await SqliteEventStore.open(new NodeSqlDriver())
    await join()
    await mom.saveNotePhoto(ID, JPEG)
    await mom.append({ kind: 'note', at: 1_000, note: 'Rash on the left arm', photo: ID }, 'Mom')
    await syncOnce(mom, callAs('tok_mom'))
    expect(await syncNotePhotos(mom, callAs('tok_mom'))).toEqual({ uploaded: 1, fetched: 0 })

    await syncOnce(dad, callAs('tok_dad'))
    expect(await dad.getNotePhoto(ID)).toBeUndefined()
    expect(await syncNotePhotos(dad, callAs('tok_dad'))).toEqual({ uploaded: 0, fetched: 1 })
    expect(await dad.getNotePhoto(ID)).toBe(JPEG)
    const note = dad.list().find((e) => e.kind === 'note')
    expect(note && 'photo' in note && note.photo).toBe(ID)
    expect(JSON.stringify(note)).not.toContain('base64')
  })

  it('leaves a photo queued while offline and sends it on the next round', async () => {
    const { NodeSqlDriver } = await import('../src/db/node-driver.test-util')
    const { SqliteEventStore } = await import('../src/domain/store')
    const { syncNotePhotos } = await import('../src/domain/notePhotoSync')
    const mom = await SqliteEventStore.open(new NodeSqlDriver())
    await mom.saveNotePhoto(ID, JPEG)
    await mom.append({ kind: 'note', at: 1_000, note: 'Rash', photo: ID }, 'Mom')
    const offline: Call = async () => { throw new Error('offline') }
    expect(await syncNotePhotos(mom, offline)).toEqual({ uploaded: 0, fetched: 0 })
    await join()
    expect(await syncNotePhotos(mom, callAs('tok_mom'))).toEqual({ uploaded: 1, fetched: 0 })
  })

  it('never uploads a photo no saved note holds', async () => {
    const { NodeSqlDriver } = await import('../src/db/node-driver.test-util')
    const { SqliteEventStore } = await import('../src/domain/store')
    const { syncNotePhotos } = await import('../src/domain/notePhotoSync')
    const mom = await SqliteEventStore.open(new NodeSqlDriver())
    await mom.saveNotePhoto(ID, JPEG)
    await join()
    expect(await syncNotePhotos(mom, callAs('tok_mom'))).toEqual({ uploaded: 0, fetched: 0 })
  })
})
