import { createElement, type ComponentProps } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { parseCardOrder } from '../domain/cardOrder'
import { TABLE_CARD_ORDER, TABLE_CARDS, withCard } from '../domain/todayCards.test-util'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { Rearrange } from './Rearrange'
import { Today } from './Today'

// Drawn on the server renderer, so the markup a screen reader relies on is checked without a browser.
const NOW = new Date(2026, 10, 20, 18, 40).getTime()
const nothing = () => {}

const props: ComponentProps<typeof Today> = {
  on: () => true,
  baby: 'Ada',
  now: NOW,
  schedule: DEFAULT_SCHEDULE,
  unit: 'ml',
  sleepGoalHours: 14,
  sleepIssues: [],
  onReviewSleep: nothing,
  asleep: false,
  day: { feeds: 2, feedMl: 180, sleepMinutes: 90, daySleepMinutes: 90, nightSleepMinutes: 0, naps: 1, wet: 1, dirty: 0, changes: 1, tummyMinutes: 10, pumpMl: 60 },
  outlook: { items: [{ id: 'nap', title: 'Next nap', from: NOW, to: NOW, basis: 'age', note: 'From age', advice: 'Dim the room' }] },
  checkup: { at: 17, label: '4 months', vaccines: ['DTaP'], around: NOW },
  logGap: { kind: 'gap', since: NOW - 6 * 3_600_000, hours: 3, dueAt: NOW },
  brief: { headline: 'All quiet', lines: [] },
  text: '',
  onText: nothing,
  onSubmitText: nothing,
  onAssistantText: async () => '',
  order: parseCardOrder(undefined, TABLE_CARD_ORDER), cards: [...TABLE_CARDS],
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
    expect(drawn).toEqual(['sayIt', 'logGap', 'feed', 'diaper', 'sleep', 'med', 'trackers', 'growth', 'vaccines', 'totals', 'comingUp', 'handoff'])
  })

  it('takes the half or full width from the row', () => {
    const half = (markup: string, id: string) => markup.includes(`data-card="${id}" class="slot small-card"`)
    expect(['feed', 'diaper', 'med'].every((id) => half(html, id))).toBe(true)
    expect(half(html, 'sleep')).toBe(false)
    const swapped = { ...props, cards: withCard('feed', { size: 'full' as const }).map((c) => (c.id === 'sleep' ? { ...c, size: 'half' as const } : c)) }
    const markup = renderToStaticMarkup(createElement(Today, swapped))
    expect(half(markup, 'feed')).toBe(false)
    expect(half(markup, 'sleep')).toBe(true)
  })

  it('names the cards in Rearrange from the rows', () => {
    const cards = withCard('feed', { label: 'Bottle time' })
    const markup = renderToStaticMarkup(
      createElement(Rearrange, { order: props.order, visible: new Set(props.order), cards, onChange: nothing, onReset: nothing, onDone: nothing }),
    )
    expect(markup).toContain('Bottle time')
    expect(markup).toContain('aria-label="Move Bottle time up"')
    expect(markup).toContain('Last diaper')
  })

  it('has no quick-button row', () => {
    expect(html).not.toContain('role="toolbar"')
  })

  const card = (id: string, markup = html) => markup.split(/(?=<div data-card=)/).find((part) => part.startsWith(`<div data-card="${id}"`)) ?? ''
  const actions = (part: string) =>
    [...(/<footer[^>]*>(.*)<\/footer>/.exec(part)?.[1] ?? '').matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((m) => m[1].replace(/<svg.*?<\/svg>/g, '').trim())

  it('puts the buttons that log on the cards themselves', () => {
    const ids = ['logGap', 'feed', 'diaper', 'sleep', 'med', 'growth', 'vaccines', 'totals', 'comingUp', 'handoff']
    expect(Object.fromEntries(ids.map((id) => [id, actions(card(id))]))).toEqual({
      logGap: ['Log a feed', 'Log a diaper', 'All quiet'],
      feed: ['Bottle', 'Breast'],
      diaper: ['Log diaper'],
      sleep: ['Sleep'],
      med: ['Log medicine'],
      growth: ['Growth &amp; milestones'],
      vaccines: ['Vaccination record'],
      totals: ['Full stats'],
      comingUp: ['Ask the coach'],
      handoff: ['Share handoff', 'Ask the agent'],
    })
  })

  it('shows the next nap on the Sleep card, and only Wake while the baby sleeps', () => {
    const asleep = renderToStaticMarkup(createElement(Today, { ...props, asleep: true, current: { start: NOW - 60_000 } }))
    expect(actions(card('sleep', asleep))).toEqual(['Wake'])
    expect(card('sleep')).toContain('class="next-nap"')
    expect(card('sleep', asleep)).not.toContain('class="next-nap"')
    const off = renderToStaticMarkup(createElement(Today, { ...props, on: (f: string) => f !== 'napForecast' }))
    expect(card('sleep', off)).not.toContain('class="next-nap"')
  })

  it('leaves out the footer when a card has nothing to do', () => {
    const off = renderToStaticMarkup(createElement(Today, { ...props, on: (f: string) => f !== 'analytics' && f !== 'agent' }))
    expect(card('totals', off)).not.toContain('<footer')
    expect(card('comingUp', off)).not.toContain('<footer')
    expect(actions(card('handoff', off))).toEqual(['Share handoff'])
  })

  it('offers Review for sleep problems and Got it on a note', () => {
    const more = renderToStaticMarkup(
      createElement(Today, {
        ...props,
        sleepIssues: [{ key: 'k', message: 'Two fell-asleeps' }] as ComponentProps<typeof Today>['sleepIssues'],
        insights: [{ id: 'i', createdAt: NOW, topic: 'sleep', title: 'Naps', body: 'Longer naps.', sources: [] }],
      }),
    )
    expect(actions(card('sleepIssues', more))).toEqual(['Review'])
    expect(actions(card('insights', more))).toEqual(['Got it'])
    expect(card('insights', more)).toContain('aria-label="Got it, Naps"')
    expect(card('sleepIssues', more)).toMatch(/<section class="card today-card" role="alert" aria-labelledby=/)
  })

  it('shows the sleep goal as a native progress bar', () => {
    expect(html).toContain('<progress class="progress" aria-label="Sleep toward the daily goal" max="840" value="90"></progress>')
  })

  it('lists the growth readings and announces the reminder politely', () => {
    expect(html).toContain('<ul class="mini-tiles"><li>')
    expect(card('logGap')).toContain('aria-live="polite" aria-atomic="true"')
  })
})
