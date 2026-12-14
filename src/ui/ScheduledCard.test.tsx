import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { DueRow } from '../state/trackerScheduleCard.model'
import { ScheduledCard } from './ScheduledCard'

const row = (kind: DueRow['kind'], label: string, clock: string): DueRow => ({
  key: `vit:default:${clock}`, trackerId: 'vit', label: `${label} ${clock}`, at: 1, clock, status: kind === 'next' ? 'upcoming' : kind, kind, needsSheet: false,
})

const ROWS = [row('missed', 'Vitamin D', '08:00'), row('due', 'Iron', '09:00'), row('next', 'Vitamin D', '20:00')]

describe('ScheduledCard', () => {
  it('lists each row with its label, clock and status wording, in order', () => {
    const html = renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)
    const items = [...html.matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => m[1].replaceAll(/<[^>]+>/g, ' ').replaceAll(/\s+/g, ' ').trim())
    expect(items).toEqual(['Vitamin D 08:00 Missed', 'Iron 09:00 Due', 'Vitamin D 20:00 Next'])
    expect(html).toContain('role="list"')
  })

  it('has no buttons and no live region yet', () => {
    const html = renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)
    expect(html).not.toContain('<button')
    expect(html).not.toContain('aria-live')
  })

  it('says how many missed times are left out only when some are', () => {
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={0} />)).not.toContain('more missed')
    expect(renderToStaticMarkup(<ScheduledCard rows={ROWS} moreMissed={2} />)).toContain('2 more missed')
  })

  it('draws nothing when there are no rows', () => {
    expect(renderToStaticMarkup(<ScheduledCard rows={[]} moreMissed={0} />)).toBe('')
  })
})
