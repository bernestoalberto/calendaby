import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseCardOrder } from '../domain/cardOrder'
import { TABLE_CARD_ORDER, TABLE_CARDS } from '../domain/todayCards.test-util'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { AddWidget } from './AddWidget'
import { Today } from './Today'

const nothing = () => {}
const props: ComponentProps<typeof Today> = {
  on: () => false, baby: 'Ada', now: 0, schedule: DEFAULT_SCHEDULE, unit: 'ml', sleepGoalHours: 14, sleepIssues: [], onReviewSleep: nothing, asleep: false,
  day: { feeds: 0, feedMl: 0, sleepMinutes: 0, daySleepMinutes: 0, nightSleepMinutes: 0, naps: 0, wet: 0, dirty: 0, changes: 0, tummyMinutes: 0, pumpMl: 0 },
  outlook: { items: [] }, brief: { headline: '', lines: [] }, text: '', onText: nothing, onSubmitText: nothing, onAssistantText: async () => '',
  order: parseCardOrder(undefined, TABLE_CARD_ORDER), cards: [...TABLE_CARDS], onOrder: nothing, onResetOrder: nothing, speech: { supported: false, listening: false, start: nothing, stop: nothing },
  onToggleSleep: nothing, onQuick: nothing, onFullStats: nothing, onGrowth: nothing, onVaccines: nothing, growth: [], insights: [],
  onDismissInsight: nothing, onShareHandoff: nothing, onAsk: nothing,
}
const drawn = (p: Partial<ComponentProps<typeof Today>>) =>
  [...renderToStaticMarkup(createElement(Today, { ...props, ...p })).matchAll(/data-card="(\w+)"/g)].map((m) => m[1])
const card = (canPin: boolean) => renderToStaticMarkup(createElement(AddWidget, { canPin, onDismiss: nothing }))
const buttons = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1])

describe('Add widget card', () => {
  it('is absent without the prop', () => {
    expect(drawn({})).not.toContain('addWidget')
  })

  it('follows the log reminder when prompted, at full width', () => {
    const ids = drawn({ widgetPrompt: true, logGap: { kind: 'gap', since: 0, hours: 3, dueAt: 0 } })
    expect(ids.slice(0, 2)).toEqual(['logGap', 'addWidget'])
    expect(TABLE_CARDS.find((c) => c.id === 'addWidget')?.size).toBe('full')
  })

  it('lands after logGap in a stored order that lacks it', () => {
    expect(parseCardOrder('["feed","logGap","sleep"]', TABLE_CARD_ORDER).join()).toContain('logGap,addWidget')
  })

  it('offers to add or dismiss when the launcher can pin', () => {
    const html = card(true)
    expect(html).toContain('Add the Calendaby widget')
    expect(buttons(html)).toEqual(['Add widget', 'Dismiss'])
    expect(html).toContain('<output></output>')
    expect(html).not.toContain('aria-live')
  })

  it('gives the steps and only Dismiss when it cannot pin', () => {
    const html = card(false)
    expect(buttons(html)).toEqual(['Dismiss'])
    expect(html).toContain('<output>To add it, long-press your home screen, tap Widgets, then choose Calendaby.</output>')
  })
})
