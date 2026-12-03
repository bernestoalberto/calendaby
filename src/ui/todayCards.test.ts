import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseCardOrder } from '../domain/cardOrder'
import { Today } from './Today'

// Drawn on the server renderer, so the markup a screen reader relies on is checked without a browser.
const NOW = new Date(2026, 10, 20, 18, 40).getTime()
const nothing = () => {}

const props: ComponentProps<typeof Today> = {
  on: () => true,
  baby: 'Ada',
  now: NOW,
  unit: 'ml',
  sleepGoalHours: 14,
  sleepIssues: [],
  onReviewSleep: nothing,
  asleep: false,
  day: { feeds: 2, feedMl: 180, sleepMinutes: 90, naps: 1, wet: 1, dirty: 0, changes: 1, tummyMinutes: 10, pumpMl: 60 },
  outlook: { items: [{ id: 'nap', title: 'Next nap', from: NOW, to: NOW, basis: 'age', note: 'From age', advice: 'Dim the room' }] },
  checkup: { at: 17, label: '4 months', vaccines: ['DTaP'], around: NOW },
  logGap: { kind: 'gap', since: NOW - 6 * 3_600_000, hours: 3, dueAt: NOW },
  brief: { headline: 'All quiet', lines: [] },
  text: '',
  onText: nothing,
  onSubmitText: nothing,
  onAssistantText: async () => '',
  order: parseCardOrder(undefined),
  onOrder: nothing,
  onResetOrder: nothing,
  speech: { supported: true, listening: false, start: nothing, stop: nothing },
  onToggleSleep: nothing,
  onQuick: nothing,
  onFullStats: nothing,
  onGrowth: nothing,
  onVaccines: nothing,
  growth: [{ measure: 'weight', label: 'Weight', text: '6 kg', at: NOW }],
  insights: [],
  onDismissInsight: nothing,
  onShareHandoff: nothing,
  onAsk: nothing,
}

const html = renderToStaticMarkup(createElement(Today, props))

describe('Today markup', () => {
  it('draws the cards in the order given', () => {
    const drawn = [...html.matchAll(/data-card="(\w+)"/g)].map((m) => m[1])
    expect(drawn).toEqual(['sayIt', 'logGap', 'quick', 'feed', 'diaper', 'sleep', 'med', 'nap', 'growth', 'vaccines', 'totals', 'comingUp', 'handoff'])
  })

  it('names the quick row as a toolbar', () => {
    expect(html).toContain('role="toolbar" aria-label="Quick log" tabindex="-1"')
  })

  it('shows the sleep goal as a native progress bar', () => {
    expect(html).toContain('<progress class="progress" aria-label="Sleep toward the daily goal" max="840" value="90"></progress>')
  })

  it('lists the growth readings and announces the reminder politely', () => {
    expect(html).toContain('<ul class="mini-tiles"><li>')
    expect(html).toContain('<section class="card tip" aria-live="polite" aria-atomic="true">')
  })
})
