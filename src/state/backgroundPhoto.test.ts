import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SHARED_KEYS } from '../domain/sharedSettings'
import { SqliteEventStore } from '../domain/store'
import { BACKGROUND_PHOTO_KEY, BACKGROUND_PHOTO_VAR, createBackgroundPhoto } from './backgroundPhoto'
import type { BackgroundPhotoRoot, BackgroundPhotoStore } from './backgroundPhoto.model'

const PHOTO = 'data:image/jpeg;base64,QUJD'

function fakeStore(initial: Record<string, string> = {}, failWrites = false): BackgroundPhotoStore & { wipe: () => void; data: Map<string, string> } {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getSetting: (key) => Promise.resolve(data.get(key)),
    setSetting: (key, value) => {
      if (failWrites) return Promise.reject(new Error('disk full'))
      data.set(key, value)
      return Promise.resolve()
    },
    wipe: () => data.clear(),
  }
}

function fakeRoot(): BackgroundPhotoRoot & { props: Map<string, string> } {
  const props = new Map<string, string>()
  return {
    props,
    style: {
      setProperty: (k, v) => void props.set(k, v ?? ''),
      removeProperty: (k) => {
        props.delete(k)
        return ''
      },
    },
  }
}

describe('background photo state', () => {
  it('loads a valid stored photo and writes it onto the page', async () => {
    const root = fakeRoot()
    const bg = createBackgroundPhoto(fakeStore({ [BACKGROUND_PHOTO_KEY]: PHOTO }), root)
    expect(await bg.load()).toBe(PHOTO)
    expect(bg.current()).toBe(PHOTO)
    expect(root.props.get(BACKGROUND_PHOTO_VAR)).toBe(`url("${PHOTO}")`)
  })

  it('falls back to the gingham look when the stored photo is missing or corrupt', async () => {
    const cases: Record<string, string>[] = [{}, { [BACKGROUND_PHOTO_KEY]: 'not a photo' }]
    for (const stored of cases) {
      const root = fakeRoot()
      root.props.set(BACKGROUND_PHOTO_VAR, 'stale')
      const bg = createBackgroundPhoto(fakeStore(stored), root)
      expect(await bg.load()).toBe('')
      expect(root.props.has(BACKGROUND_PHOTO_VAR)).toBe(false)
    }
  })

  it('saves a valid photo and applies it', async () => {
    const store = fakeStore()
    const root = fakeRoot()
    const bg = createBackgroundPhoto(store, root)
    expect(await bg.save(PHOTO)).toEqual({ ok: true })
    expect(store.data.get(BACKGROUND_PHOTO_KEY)).toBe(PHOTO)
    expect(root.props.get(BACKGROUND_PHOTO_VAR)).toBe(`url("${PHOTO}")`)
  })

  it('rejects an invalid photo without changing anything', async () => {
    const store = fakeStore({ [BACKGROUND_PHOTO_KEY]: PHOTO })
    const root = fakeRoot()
    const bg = createBackgroundPhoto(store, root)
    await bg.load()
    const result = await bg.save('data:image/png;base64,AAAA')
    expect(result.ok).toBe(false)
    expect(result.ok ? '' : result.reason).toMatch(/JPEG/)
    expect(store.data.get(BACKGROUND_PHOTO_KEY)).toBe(PHOTO)
    expect(bg.current()).toBe(PHOTO)
    expect(root.props.get(BACKGROUND_PHOTO_VAR)).toBe(`url("${PHOTO}")`)
  })

  it('a failed write changes nothing and returns the reason', async () => {
    const root = fakeRoot()
    const bg = createBackgroundPhoto(fakeStore({}, true), root)
    const result = await bg.save(PHOTO)
    expect(result).toEqual({ ok: false, reason: 'disk full' })
    expect(bg.current()).toBe('')
    expect(root.props.has(BACKGROUND_PHOTO_VAR)).toBe(false)
  })

  it('clear removes the stored photo and the page property', async () => {
    const store = fakeStore({ [BACKGROUND_PHOTO_KEY]: PHOTO })
    const root = fakeRoot()
    const bg = createBackgroundPhoto(store, root)
    await bg.load()
    expect(await bg.clear()).toEqual({ ok: true })
    expect(store.data.get(BACKGROUND_PHOTO_KEY)).toBe('')
    expect(bg.current()).toBe('')
    expect(root.props.has(BACKGROUND_PHOTO_VAR)).toBe(false)
  })

  it('stays on this phone: the key is not shared, and the real store wipe() forgets it', async () => {
    expect(SHARED_KEYS).not.toContain(BACKGROUND_PHOTO_KEY)
    const store = await SqliteEventStore.open(new NodeSqlDriver())
    const root = fakeRoot()
    const bg = createBackgroundPhoto(store, root)
    expect(await bg.save(PHOTO)).toEqual({ ok: true })
    await store.wipe()
    expect(await bg.load()).toBe('')
    expect(root.props.has(BACKGROUND_PHOTO_VAR)).toBe(false)
  })

  it('after wipe() the next load finds no photo and shows the gingham look', async () => {
    const store = fakeStore({ [BACKGROUND_PHOTO_KEY]: PHOTO })
    const root = fakeRoot()
    const bg = createBackgroundPhoto(store, root)
    await bg.load()
    store.wipe()
    expect(await bg.load()).toBe('')
    expect(root.props.has(BACKGROUND_PHOTO_VAR)).toBe(false)
  })
})
