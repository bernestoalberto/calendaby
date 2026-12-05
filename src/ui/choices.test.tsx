import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_SCHEDULE } from '../domain/schedule'
import { CHOICE_ICONS } from '../domain/choices'
import { CHOICE_ICON_COMPONENTS } from './choiceIcons'
import { Timeline } from './Timeline'
import { visibleFilter } from './timelineItems'

const NOW = new Date(2026, 11, 5, 14, 30).getTime()
const noop = () => undefined

function renderTimeline(on: (f: string) => boolean, events: BabyEvent[] = []): ReactElement {
  return <Timeline events={events} now={NOW} schedule={DEFAULT_SCHEDULE} unit="ml" baby="Sam" activityTypes={[]} on={on} issues={[]} onDelete={noop} onEdit={noop} />
}

describe('choice icons', () => {
  it('maps every icon id the rules accept', () => {
    expect(Object.keys(CHOICE_ICON_COMPONENTS).sort((a, b) => a.localeCompare(b))).toEqual([...CHOICE_ICONS].sort((a, b) => a.localeCompare(b)))
  })
})

describe('Timeline filters from choices', () => {
  it('renders the seed pills with their labels and icons when no provider is given', () => {
    const html = renderToStaticMarkup(renderTimeline(() => false))
    for (const label of ['All Events', 'Sleep', 'Feeds', 'Diapers', 'Meds']) expect(html).toContain(label)
    expect(html).not.toContain('Activities')
    expect(html).toMatch(/<button type="button" role="tab" aria-selected="true">All Events<\/button>/)
    expect(html.match(/<button type="button" role="tab" aria-selected="false"><svg[^>]*width="16"[^>]*>[\s\S]*?<\/svg> (Sleep|Feeds|Diapers|Meds)<\/button>/g)?.length).toBe(4)
  })

  it('shows Activities when activities is off but pumping is on', () => {
    const html = renderToStaticMarkup(renderTimeline((f) => f === 'pumping'))
    expect(html).toContain('Activities')
  })

  it('renders the map labels from mapScale, each placed at its hour of the day', () => {
    const html = renderToStaticMarkup(renderTimeline(() => false))
    const scale = /<div class="map-scale"[^>]*>([\s\S]*?)<\/div>/.exec(html)?.[1] ?? ''
    expect([...scale.matchAll(/<span[^>]*>([^<]*)<\/span>/g)].map((m) => m[1])).toEqual(['12a', '6a', '12p', '6p', '12a'])
    expect([...scale.matchAll(/--at:([\d.]+)/g)].map((m) => Number(m[1]))).toEqual([0, 0.25, 0.5, 0.75, 1])
  })

  it('falls back to all when the selected filter is no longer offered', () => {
    expect(visibleFilter('activity', ['all', 'sleep'])).toBe('all')
    expect(visibleFilter('sleep', ['all', 'sleep'])).toBe('sleep')
  })
})
