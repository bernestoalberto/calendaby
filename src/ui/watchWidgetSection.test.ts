import { describe, expect, it, vi } from 'vitest'
import type { WidgetStatus } from '../domain/widgetPrompt.model'
import { watchWidgetSection } from './watchWidgetStatus'

const bridge = vi.hoisted(() => ({ status: { placed: false, canPin: true } as WidgetStatus, resume: () => {} }))
vi.mock('../widget', () => ({
  isAndroidNative: () => true,
  widgetStatus: async () => bridge.status && { ...bridge.status },
  onWidgetResume: (handler: () => void) => {
    bridge.resume = handler
    return () => {}
  },
}))
const main = { focus: vi.fn() }
vi.stubGlobal('document', Object.assign(new EventTarget(), { activeElement: { closest: () => ({}) }, getElementById: () => main }))
const settle = () => new Promise((resolve) => setTimeout(resolve))

describe('watchWidgetSection', () => {
  it('reports only changes, and keeps focus when its button goes away', async () => {
    const seen = vi.fn()
    const stop = watchWidgetSection(seen)
    await settle()
    bridge.resume()
    await settle()
    expect(seen).toHaveBeenCalledTimes(1)
    expect(main.focus).not.toHaveBeenCalled()
    bridge.status = { placed: true, canPin: true }
    bridge.resume()
    await settle()
    expect(seen).toHaveBeenCalledTimes(2)
    expect(main.focus).toHaveBeenCalledTimes(1)
    stop()
  })
})

describe('watchWidgetSection with a failed first read', () => {
  it('reports no pin support, so the steps show', async () => {
    bridge.status = undefined as unknown as WidgetStatus
    const seen = vi.fn()
    const stop = watchWidgetSection(seen)
    await settle()
    expect(seen).toHaveBeenLastCalledWith({ placed: false, canPin: false })
    stop()
  })
})
