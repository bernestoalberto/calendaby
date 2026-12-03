import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WidgetStatus } from '../domain/widgetPrompt.model'
import { WIDGET_DISMISSED_KEY, WIDGET_DISMISSED_VALUE } from '../domain/widgetPrompt'
import { dismissWidgetPrompt, watchWidgetPrompt } from './watchWidgetPrompt'

const bridge = vi.hoisted(() => ({
  android: true,
  status: undefined as WidgetStatus | undefined,
  resume: () => {},
  stop: vi.fn(),
}))

vi.mock('../widget', () => ({
  isAndroidNative: () => bridge.android,
  widgetStatus: async () => bridge.status,
  onWidgetResume: (handler: () => void) => {
    bridge.resume = handler
    return bridge.stop
  },
}))

const page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
vi.stubGlobal('document', page)
const settle = () => new Promise((resolve) => setTimeout(resolve))
const store = (dismissed?: string) => ({ getSetting: vi.fn(async () => dismissed) })

describe('watchWidgetPrompt', () => {
  beforeEach(() => {
    bridge.android = true
    bridge.status = { placed: false, canPin: true }
  })

  it('does nothing off Android', async () => {
    bridge.android = false
    const s = store()
    const seen = vi.fn()
    watchWidgetPrompt(s, seen)()
    await settle()
    expect(s.getSetting).not.toHaveBeenCalled()
    expect(seen).not.toHaveBeenCalled()
  })

  it('reports once both are known, and again on resume and return to view', async () => {
    const seen = vi.fn()
    const stop = watchWidgetPrompt(store(), seen)
    expect(seen).not.toHaveBeenCalled()
    await settle()
    expect(seen).toHaveBeenLastCalledWith({ show: true, canPin: true })
    bridge.status = { placed: true, canPin: true }
    bridge.resume()
    await settle()
    expect(seen).toHaveBeenLastCalledWith({ show: false, canPin: true })
    bridge.status = { placed: false, canPin: false }
    page.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(seen).toHaveBeenLastCalledWith({ show: true, canPin: false })
    stop()
    expect(bridge.stop).toHaveBeenCalled()
  })

  it('stays hidden when dismissed', async () => {
    const seen = vi.fn()
    const stop = watchWidgetPrompt(store('1'), seen)
    await settle()
    expect(seen).toHaveBeenLastCalledWith({ show: false, canPin: true })
    stop()
  })

  it('stops the status watch once the dismissal is known', async () => {
    bridge.stop.mockClear()
    const stop = watchWidgetPrompt(store('1'), vi.fn())
    await settle()
    expect(bridge.stop).toHaveBeenCalled()
    stop()
  })

  it('ignores results after stopping', async () => {
    const seen = vi.fn()
    watchWidgetPrompt(store(), seen)()
    await settle()
    expect(seen).not.toHaveBeenCalled()
  })
})

describe('focus and dismissal', () => {
  const main = { focus: vi.fn() }
  const focused = (inside: boolean) =>
    Object.assign(page, { activeElement: { closest: () => (inside ? {} : null) }, getElementById: () => main })

  it.each([
    [true, 1],
    [false, 0],
  ])('moves focus to main when the card goes away with focus inside: %s', async (inside, calls) => {
    main.focus.mockClear()
    bridge.android = true
    bridge.status = { placed: false, canPin: true }
    focused(inside)
    const stop = watchWidgetPrompt(store(), vi.fn())
    await settle()
    expect(main.focus).not.toHaveBeenCalled()
    bridge.status = { placed: true, canPin: true }
    bridge.resume()
    await settle()
    expect(main.focus).toHaveBeenCalledTimes(calls)
    stop()
  })

  it('reads back what Dismiss writes', async () => {
    const saved = new Map<string, string>()
    const both = {
      getSetting: async (key: string) => saved.get(key),
      setSetting: async (key: string, value: string) => void saved.set(key, value),
    }
    focused(false)
    await dismissWidgetPrompt(both)
    bridge.status = { placed: false, canPin: true }
    const seen = vi.fn()
    const stop = watchWidgetPrompt(both, seen)
    await settle()
    expect(saved.get(WIDGET_DISMISSED_KEY)).toBe(WIDGET_DISMISSED_VALUE)
    expect(seen).toHaveBeenLastCalledWith({ show: false, canPin: true })
    stop()
  })
})
