import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { AddWidgetSection, WidgetSectionBody } from './AddWidgetSection'

const bridge = vi.hoisted(() => ({ android: true }))
vi.mock('../widget', () => ({
  isAndroidNative: () => bridge.android,
  widgetStatus: async () => undefined,
  requestWidgetPin: async () => false,
  onWidgetResume: () => () => {},
}))

const STEPS = 'To add it, long-press your home screen, tap Widgets, then choose Calendaby.'
const section = () => renderToStaticMarkup(createElement(AddWidgetSection))
const body = (placed: boolean, canPin: boolean) => renderToStaticMarkup(createElement(WidgetSectionBody, { status: { placed, canPin } }))

describe('AddWidgetSection', () => {
  it('renders nothing off Android', () => {
    bridge.android = false
    expect(section()).toBe('')
    bridge.android = true
  })

  it('gives no steps and no button before the first read', () => {
    expect(section()).toContain('Home screen widget')
    expect(section()).not.toContain('long-press')
    expect(section()).not.toContain('<button')
  })

  it('follows the card rules without Dismiss when not placed', () => {
    expect(body(false, true)).toContain('>Add widget</button>')
    expect(body(false, true)).toContain('<output></output>')
    expect(body(false, true)).not.toContain('Dismiss')
    expect(body(false, false)).toContain(STEPS)
    expect(body(false, false)).not.toContain('<button')
  })

  it('only says it is on the home screen when placed', () => {
    expect(body(true, true)).toContain('The widget is on your home screen.')
    expect(body(true, true)).not.toContain('<button')
    expect(body(true, true)).not.toContain('long-press')
  })
})
