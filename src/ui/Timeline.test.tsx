import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MIN_PICK_YEAR } from '../domain/dayPick'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import type { TrackerDef } from '../domain/trackerStore.model'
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

describe('Timeline custom trackers', () => {
  const noop = () => undefined
  const at = (h: number, m: number) => new Date(2026, 11, 5, h, m).getTime()
  const tummy = (id: string, time: number) => ({ id, kind: 'track', trackerId: 'tummy', label: 'Old name', measure: 'done', value: 1, at: time, loggedBy: 'Mum' }) as BabyEvent
  const renderTrackers = (events: BabyEvent[], trackers: TrackerDef[] = []) =>
    renderToStaticMarkup(
      <Timeline
        events={events}
        now={NOW}
        schedule={DEFAULT_SCHEDULE}
        unit="ml"
        baby="Sam"
        activityTypes={[]}
        trackers={trackers}
        trackerColors={[{ id: 'sage', label: 'Sage', hex: '#2f5a47' }]}
        on={() => false}
        issues={[]}
        onDelete={noop}
        onEdit={noop}
      />,
    )

  it('colours the dot from the palette table with readable text', () => {
    const html = renderTrackers([tummy('t1', at(9, 0))], [{ id: 'tummy', icon: 'sun', color: 'sage', label: 'Tummy time' } as TrackerDef])
    expect(html).toContain('background:#2f5a47;color:#ffffff')
  })

  it('names a renamed tracker by its current definition in the heading and Edit/Delete labels', () => {
    const html = renderTrackers([tummy('t1', at(9, 0))], [{ id: 'tummy', icon: 'sun', color: 'sage', label: 'Tummy time' } as TrackerDef])
    expect(html).toContain('<h4>Tummy time</h4>')
    expect(html).toContain('aria-label="Edit Tummy time at 9:00 AM"')
    expect(html).toContain('aria-label="Delete Tummy time at 9:00 AM"')
    expect(html).not.toContain('Old name')
  })

  it('renders an unsynced co-parent tracker with its saved label and a neutral dot', () => {
    const html = renderTrackers([tummy('t1', at(9, 0))])
    expect(html).toContain('Old name')
    expect(html).not.toMatch(/thread-dot track" style=/)
  })

  it('names Edit and Delete with the clock time for repeated entries', () => {
    const html = renderTrackers([tummy('t1', at(9, 0)), tummy('t2', at(10, 30))])
    const labels = [...html.matchAll(/aria-label="(Edit [^"]*)"/g)].map((m) => m[1])
    expect(new Set(labels).size).toBe(labels.length)
    expect(html).toMatch(/aria-label="Delete [^"]*10:30[^"]*"/)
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
