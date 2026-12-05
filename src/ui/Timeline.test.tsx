import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MIN_PICK_YEAR } from '../domain/dayPick'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { Timeline } from './Timeline'
import { buildDayItems } from './timelineItems'

// Saturday 5 December 2026, local time.
const NOW = new Date(2026, 11, 5, 14, 30).getTime()
const SATURDAY = 6

const MORNING_FEED = new Date(2026, 11, 5, 8, 15).getTime()
const NAP_START = new Date(2026, 11, 5, 10).getTime()
const NAP_END = new Date(2026, 11, 5, 11).getTime()
const DAY_EVENTS = [
  { id: 'f1', kind: 'feed', method: 'bottle', amountMl: 90, at: MORNING_FEED, loggedBy: 'Dad' },
  { id: 's1', kind: 'sleep', phase: 'start', at: NAP_START, loggedBy: 'Dad' },
  { id: 's2', kind: 'sleep', phase: 'end', at: NAP_END, loggedBy: 'Mum' },
] as BabyEvent[]

function render(events: BabyEvent[] = []): string {
  const noop = () => undefined
  return renderToStaticMarkup(
    <Timeline events={events} now={NOW} schedule={DEFAULT_SCHEDULE} unit="ml" baby="Sam" activityTypes={[]} on={() => false} issues={[]} onDelete={noop} onEdit={noop} />,
  )
}

describe('Timeline day picker', () => {
  it('marks the root with the shown weekday for its colour', () => {
    expect(render()).toMatch(new RegExp(`^<div class="stack"[^>]*data-weekday="${SATURDAY}"`))
  })

  it('offers a native date input capped at today, named with the weekday', () => {
    const html = render()
    expect(html).toMatch(/<input[^>]*type="date"[^>]*max="2026-12-05"/)
    expect(html).toMatch(new RegExp(`<input[^>]*type="date"[^>]*min="${MIN_PICK_YEAR}-01-01"`))
    expect(html).toMatch(/<input[^>]*aria-label="[^"]*Saturday[^"]*"/)
  })

  it('hides the Today button while today is shown', () => {
    expect(render()).not.toContain('>Today</button>')
  })
})

describe('Timeline thread', () => {
  it('shows a row for the sleep and for the feed, newest first, with totals', () => {
    const html = render(DAY_EVENTS)
    const rows = [...html.matchAll(/<li class="thread-item">/g)]
    expect(rows).toHaveLength(2)
    expect(html.indexOf('Edit this sleep')).toBeLessThan(html.indexOf('by Dad'))
    expect(html).toContain('Woke at')
    expect(html).not.toContain('Nothing logged')
  })

  it('uses wakeWindowMaxHours when labeling awake gaps between sleeps', () => {
    const dayStart = new Date(2026, 11, 5, 0, 0).getTime()
    const twoSleeps: BabyEvent[] = [
      { id: 'a1', kind: 'sleep', phase: 'start', at: dayStart + 1 * 3_600_000, loggedBy: 'Dad' },
      { id: 'a2', kind: 'sleep', phase: 'end', at: dayStart + 2 * 3_600_000, loggedBy: 'Dad' },
      { id: 'a3', kind: 'sleep', phase: 'start', at: dayStart + 11 * 3_600_000, loggedBy: 'Dad' },
      { id: 'a4', kind: 'sleep', phase: 'end', at: dayStart + 12 * 3_600_000, loggedBy: 'Dad' },
    ]
    const withDefault = buildDayItems(twoSleeps, dayStart, NOW)
    const withCustom = buildDayItems(twoSleeps, dayStart, NOW, { wakeWindowMaxHours: 12 })
    expect(withDefault.filter((i) => i.type === 'wake')).toHaveLength(0)
    expect(withCustom.filter((i) => i.type === 'wake')).toHaveLength(1)
  })
})
