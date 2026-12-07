import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { BabyEvent } from '../domain/events'
import { parseSchedule } from '../domain/schedule'
import { YearReviewSheet } from './YearReview'

const SCHEDULE = parseSchedule({ dayStart: '07:00', nightStart: '19:00' })

describe('YearReviewSheet', () => {
  it('renders story card and share button when events exist', () => {
    const now = new Date(2026, 11, 7, 10, 0).getTime()
    const events: BabyEvent[] = [
      { id: '1', kind: 'feed', at: now - 3_600_000, loggedBy: 'Mom', method: 'bottle', amountMl: 120 },
      { id: '2', kind: 'diaper', at: now - 1_800_000, loggedBy: 'Dad', contents: 'wet' },
    ]
    const html = renderToStaticMarkup(
      <YearReviewSheet
        baby="Mia"
        now={now}
        events={events}
        unit="ml"
        schedule={SCHEDULE}
        activityTypes={[]}
        onShare={() => undefined}
        onClose={() => undefined}
      />,
    )
    expect(html).toContain("Mia&#x27;s 2026 Year in Review")
    expect(html).toContain('2 entries')
    expect(html).toContain('Share recap')
  })

  it('renders empty state when there are no events', () => {
    const now = new Date(2026, 11, 7, 10, 0).getTime()
    const html = renderToStaticMarkup(
      <YearReviewSheet
        baby="Mia"
        now={now}
        events={[]}
        unit="oz"
        schedule={SCHEDULE}
        activityTypes={[]}
        onShare={() => undefined}
        onClose={() => undefined}
      />,
    )
    expect(html).toContain('No entries logged in 2026 yet')
  })
})
