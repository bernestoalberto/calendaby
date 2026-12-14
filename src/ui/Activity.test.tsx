import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import type { TrackerDef } from '../domain/trackerStore.model'
import { Activity } from './Activity'

const NOW = Date.UTC(2026, 11, 5, 12)
const GOAL_MIN = 20
const TUMMY_MIN = 5
const MINUTE_MS = 60_000

describe('Activity recent list with custom trackers', () => {
  it('names a renamed tracker entry by its current definition', () => {
    const noop = () => undefined
    const entry = { id: 't1', kind: 'track', trackerId: 'bath', label: 'Old name', measure: 'done', value: 1, at: NOW - MINUTE_MS, loggedBy: 'Mum' } as BabyEvent
    const trackers = [{ id: 'bath', label: 'Bath time', icon: 'spark', color: 'sage', state: 'hidden', measure: 'done' }] as unknown as TrackerDef[]
    const html = renderToStaticMarkup(
      <Activity baby="Sam" events={[entry]} now={NOW} types={[]} trackers={trackers} quickMinutes={[]} goalMin={GOAL_MIN} onGoal={noop} onLog={noop} onEdit={noop} />,
    )
    expect(html).toContain('aria-label="Edit Bath time"')
    expect(html).not.toContain('Old name')
  })
})

function render(events: BabyEvent[], goalMin: number): string {
  const noop = () => undefined
  return renderToStaticMarkup(
    <Activity baby="Sam" events={events} now={NOW} types={[]} quickMinutes={[]} goalMin={goalMin} onGoal={noop} onLog={noop} onEdit={noop} />,
  )
}

describe('Activity tummy time progress', () => {
  it('renders a native, labelled <progress> toward the goal', () => {
    const tummy = { id: 'a1', kind: 'activity', at: NOW - MINUTE_MS, type: 'tummy', durationMin: TUMMY_MIN } as BabyEvent
    const html = render([tummy], GOAL_MIN)
    expect(html).toMatch(/<progress[^>]*class="progress"/)
    expect(html).toMatch(/<progress[^>]*aria-label="Tummy time toward the daily goal"/)
    expect(html).toMatch(new RegExp(`<progress[^>]*max="${GOAL_MIN}"`))
    expect(html).toMatch(new RegExp(`<progress[^>]*value="${TUMMY_MIN}"`))
    expect(html).not.toContain('role="progressbar"')
  })

  it('keeps max at least 1 when the goal is 0', () => {
    expect(render([], 0)).toMatch(/<progress[^>]*max="1"/)
  })
})
