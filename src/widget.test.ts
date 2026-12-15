import { afterEach, describe, expect, it, vi } from 'vitest'
import type { WidgetSnapshot } from './domain/widgetSnapshot'

const native = vi.hoisted(() => ({
  isNative: false,
  platform: 'web',
  update: vi.fn(),
  clear: vi.fn(),
  consumeAction: vi.fn(),
  addListener: vi.fn(),
  status: vi.fn(),
  pin: vi.fn(),
}))

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.isNative,
    getPlatform: () => native.platform,
  },
  registerPlugin: () => ({
    update: native.update,
    clear: native.clear,
    consumeAction: native.consumeAction,
    addListener: native.addListener,
    status: native.status,
    pin: native.pin,
  }),
}))

import {
  clearWidget,
  consumeWidgetAction,
  isAndroidNative,
  onWidgetAction,
  onWidgetResume,
  requestWidgetPin,
  updateWidget,
  widgetStatus,
} from './widget'

const SAMPLE: WidgetSnapshot = {
  feed: '2:15 PM',
  diaper: '1:40 PM',
  sleep: '12:00 PM',
  feedAt: 1_700_000_000_000,
  diaperAt: 1_700_000_000_000,
  sleepAt: 1_700_000_000_000,
  asleep: false,
  updatedAt: 1_700_000_000_000,
  tiles: [],
}

afterEach(() => {
  native.isNative = false
  native.platform = 'web'
  native.update.mockReset()
  native.clear.mockReset()
  native.consumeAction.mockReset()
  native.addListener.mockReset()
  native.status.mockReset()
  native.pin.mockReset()
  vi.restoreAllMocks()
})

describe('widget bridge', () => {
  it('is a no-op on web', async () => {
    native.isNative = false
    native.platform = 'web'

    await updateWidget(SAMPLE)
    await clearWidget()
    expect(await consumeWidgetAction()).toBeUndefined()
    const off = onWidgetAction(vi.fn())
    off()

    expect(native.update).not.toHaveBeenCalled()
    expect(native.clear).not.toHaveBeenCalled()
    expect(native.consumeAction).not.toHaveBeenCalled()
    expect(native.addListener).not.toHaveBeenCalled()
  })

  it('is a no-op on iOS native', async () => {
    native.isNative = true
    native.platform = 'ios'

    await updateWidget(SAMPLE)
    await clearWidget()
    expect(await consumeWidgetAction()).toBeUndefined()
    const off = onWidgetAction(vi.fn())
    off()

    expect(native.update).not.toHaveBeenCalled()
    expect(native.clear).not.toHaveBeenCalled()
    expect(native.consumeAction).not.toHaveBeenCalled()
    expect(native.addListener).not.toHaveBeenCalled()
  })

  it('forwards update, clear, and validated consumeAction on Android native', async () => {
    native.isNative = true
    native.platform = 'android'
    native.update.mockResolvedValue(undefined)
    native.clear.mockResolvedValue(undefined)
    native.consumeAction.mockResolvedValueOnce({ action: 'feed' }).mockResolvedValueOnce({ action: 'bogus' })

    await updateWidget(SAMPLE)
    expect(native.update).toHaveBeenCalledWith(SAMPLE)

    await clearWidget()
    expect(native.clear).toHaveBeenCalledTimes(1)

    expect(await consumeWidgetAction()).toBe('feed')
    expect(await consumeWidgetAction()).toBeUndefined()
  })

  it('validates widgetAction listener events and cleans up on unsubscribe', async () => {
    native.isNative = true
    native.platform = 'android'
    const remove = vi.fn().mockResolvedValue(undefined)
    let listener: ((payload: { action?: unknown }) => void) | undefined
    native.addListener.mockImplementation((_event: string, fn: (payload: { action?: unknown }) => void) => {
      listener = fn
      return Promise.resolve({ remove })
    })

    const received: string[] = []
    const off = onWidgetAction((action) => received.push(action))

    expect(native.addListener).toHaveBeenCalledWith('widgetAction', expect.any(Function))
    listener?.({ action: 'diaper' })
    listener?.({ action: 'unknown' })
    listener?.({ action: 'sleep' })
    expect(received).toEqual(['diaper', 'sleep'])

    off()
    await Promise.resolve()
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('drains consumeAction when widgetAction fires a wakeup with no inline action', async () => {
    native.isNative = true
    native.platform = 'android'
    let listener: ((payload: { action?: unknown }) => void) | undefined
    native.addListener.mockImplementation((_event: string, fn: (payload: { action?: unknown }) => void) => {
      listener = fn
      return Promise.resolve({ remove: vi.fn().mockResolvedValue(undefined) })
    })
    native.consumeAction.mockResolvedValueOnce({ action: 'feed' }).mockResolvedValueOnce({ action: null })

    const received: string[] = []
    const off = onWidgetAction((action) => received.push(action))

    listener?.({})
    listener?.({})
    await Promise.resolve()
    await Promise.resolve()

    expect(native.consumeAction).toHaveBeenCalledTimes(2)
    expect(received).toEqual(['feed'])
    off()
  })

  it('catches native rejections and logs via console.warn without throwing', async () => {
    native.isNative = true
    native.platform = 'android'
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    native.update.mockRejectedValue(new Error('update failed'))
    native.clear.mockRejectedValue(new Error('clear failed'))
    native.consumeAction.mockRejectedValue(new Error('consume failed'))
    native.addListener.mockRejectedValue(new Error('listen failed'))

    await expect(updateWidget(SAMPLE)).resolves.toBeUndefined()
    await expect(clearWidget()).resolves.toBeUndefined()
    await expect(consumeWidgetAction()).resolves.toBeUndefined()
    const off = onWidgetAction(vi.fn())
    await Promise.resolve()
    off()

    expect(warn).toHaveBeenCalledTimes(4)
  })
})

const android = () => {
  native.isNative = true
  native.platform = 'android'
}

describe('widget pin bridge', () => {
  it.each([
    ['web', false],
    ['ios', true],
  ])('makes no native call on %s', async (platform, isNative) => {
    native.platform = platform
    native.isNative = isNative

    expect(isAndroidNative()).toBe(false)
    expect(await widgetStatus()).toBeUndefined()
    expect(await requestWidgetPin()).toBe(false)
    onWidgetResume(vi.fn())()

    expect(native.status).not.toHaveBeenCalled()
    expect(native.pin).not.toHaveBeenCalled()
    expect(native.addListener).not.toHaveBeenCalled()
  })

  it('returns valid status and pin results on Android', async () => {
    android()
    native.status.mockResolvedValue({ placed: false, canPin: true })
    native.pin.mockResolvedValue({ requested: true })

    expect(isAndroidNative()).toBe(true)
    expect(await widgetStatus()).toEqual({ placed: false, canPin: true })
    expect(await requestWidgetPin()).toBe(true)
  })

  it.each([
    ['rejection', () => Promise.reject(new Error('nope'))],
    ['bad shape', () => Promise.resolve({ placed: 'no', requested: 'yes' })],
  ])('warns and falls back on %s', async (_name, result) => {
    android()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    native.status.mockImplementation(result)
    native.pin.mockImplementation(result)

    expect(await widgetStatus()).toBeUndefined()
    expect(await requestWidgetPin()).toBe(false)
    expect(warn).toHaveBeenCalledTimes(2)
  })

  it('forwards resume events until unsubscribed', async () => {
    android()
    const remove = vi.fn().mockResolvedValue(undefined)
    let listener: (() => void) | undefined
    native.addListener.mockImplementation((_event: string, fn: () => void) => {
      listener = fn
      return Promise.resolve({ remove })
    })
    const handler = vi.fn()

    const off = onWidgetResume(handler)
    expect(native.addListener).toHaveBeenCalledWith('widgetResume', expect.any(Function))
    listener?.()
    await Promise.resolve()
    off()
    listener?.()

    expect(handler).toHaveBeenCalledTimes(1)
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('removes the listener when unsubscribed before addListener resolves', async () => {
    android()
    const remove = vi.fn().mockResolvedValue(undefined)
    let resolve: ((handle: { remove: typeof remove }) => void) | undefined
    native.addListener.mockReturnValue(new Promise((r) => (resolve = r)))

    onWidgetResume(vi.fn())()
    resolve?.({ remove })
    await Promise.resolve()
    await Promise.resolve()

    expect(remove).toHaveBeenCalledTimes(1)
  })
})