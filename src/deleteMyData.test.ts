import { afterEach, describe, expect, it, vi } from 'vitest'
import type { callBackend } from './agents/remote'
import type { SqliteEventStore } from './domain/store'

const mocks = vi.hoisted(() => ({
  cancelAllNotifications: vi.fn(),
  clearWidget: vi.fn(),
  forgetPendingJoin: vi.fn(),
}))

vi.mock('./notifications', () => ({
  cancelAllNotifications: mocks.cancelAllNotifications,
}))

vi.mock('./widget', () => ({
  clearWidget: mocks.clearWidget,
}))

vi.mock('./pendingJoin', () => ({
  forgetPendingJoin: mocks.forgetPendingJoin,
}))

import { deleteMyData } from './deleteMyData'

afterEach(() => {
  mocks.cancelAllNotifications.mockReset()
  mocks.clearWidget.mockReset()
  mocks.forgetPendingJoin.mockReset()
  vi.unstubAllGlobals()
})

function fakeStore(wipe: () => Promise<void>): SqliteEventStore {
  return { wipe } as unknown as SqliteEventStore
}

describe('deleteMyData', () => {
  it('calls clearWidget after server delete and before store.wipe when signed in', async () => {
    const order: string[] = []
    vi.stubGlobal('localStorage', { removeItem: vi.fn() })
    const call = vi.fn(async () => {
      order.push('server')
    })
    mocks.cancelAllNotifications.mockImplementation(async () => {
      order.push('notifications')
    })
    mocks.clearWidget.mockImplementation(async () => {
      order.push('widget')
    })
    const wipe = vi.fn(async () => {
      order.push('wipe')
    })

    await deleteMyData(fakeStore(wipe), true, call as typeof callBackend)

    expect(call).toHaveBeenCalledWith('deleteMyData', {})
    expect(order.indexOf('server')).toBeLessThan(order.indexOf('widget'))
    expect(order.indexOf('widget')).toBeLessThan(order.indexOf('wipe'))
  })

  it('does not call clearWidget or store.wipe if server delete rejects', async () => {
    vi.stubGlobal('localStorage', { removeItem: vi.fn() })
    const call = vi.fn(async () => {
      throw new Error('server down')
    })
    const wipe = vi.fn(async () => undefined)

    await expect(deleteMyData(fakeStore(wipe), true, call)).rejects.toThrow('server down')
    expect(mocks.clearWidget).not.toHaveBeenCalled()
    expect(wipe).not.toHaveBeenCalled()
  })

  it('skips server delete and calls clearWidget and store.wipe when signed out', async () => {
    vi.stubGlobal('localStorage', { removeItem: vi.fn() })
    const call = vi.fn(async () => undefined)
    mocks.cancelAllNotifications.mockResolvedValue(undefined)
    mocks.clearWidget.mockResolvedValue(undefined)
    const wipe = vi.fn(async () => undefined)

    await deleteMyData(fakeStore(wipe), false, call as typeof callBackend)

    expect(call).not.toHaveBeenCalled()
    expect(mocks.clearWidget).toHaveBeenCalledTimes(1)
    expect(wipe).toHaveBeenCalledTimes(1)
  })
})
