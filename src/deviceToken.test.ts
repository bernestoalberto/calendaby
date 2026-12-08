import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDeviceToken, getOrCreateDeviceToken } from './deviceToken'

let store: Record<string, string>

describe('deviceToken', () => {
  beforeEach(() => {
    store = {}
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store[k] ?? null,
      setItem: (k: string, v: string) => {
        store[k] = v
      },
      removeItem: (k: string) => {
        delete store[k]
      },
    })
    clearDeviceToken()
  })

  afterEach(() => {
    clearDeviceToken()
    vi.unstubAllGlobals()
  })

  it('creates a 256-bit dev_ token and reuses it across calls', () => {
    const first = getOrCreateDeviceToken()
    expect(first).toMatch(/^dev_[0-9a-f]{64}$/)
    expect(getOrCreateDeviceToken()).toBe(first)
    expect(store['calendaby.deviceToken']).toBe(first)
  })

  it('ignores malformed stored values and rotates after clearDeviceToken', () => {
    store['calendaby.deviceToken'] = 'not-a-valid-token'
    const created = getOrCreateDeviceToken()
    expect(created).toMatch(/^dev_[0-9a-f]{64}$/)
    clearDeviceToken()
    expect(store['calendaby.deviceToken']).toBeUndefined()
    const next = getOrCreateDeviceToken()
    expect(next).toMatch(/^dev_[0-9a-f]{64}$/)
    expect(next).not.toBe(created)
  })
})
