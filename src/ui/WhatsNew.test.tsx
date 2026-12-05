import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { WhatsNewItem } from '../domain/whatsNew.model'
import { WhatsNewBanner, WhatsNewSheet } from './WhatsNew'

const ITEMS: WhatsNewItem[] = [
  { id: 'one', title: 'Pick any day', body: 'Tap the date pill on Timeline.', tab: 'timeline', target: 'date-pill', where: 'Timeline > Date pill', sort: 10, seen: false },
  { id: 'two', title: 'Smart defaults', body: 'Bottle pre-fills your usual milk.', tab: 'log', target: 'bottle-card', where: 'Top bar > + > Bottle', sort: 20, seen: false },
]

describe('WhatsNew UI', () => {
  it('renders a non-intrusive banner on Today with unseen count and actions', () => {
    const noop = () => undefined
    const html = renderToStaticMarkup(<WhatsNewBanner count={2} onOpen={noop} onDismiss={noop} />)
    expect(html).toContain("What&#x27;s new (2)")
    expect(html).toContain('Take a quick look')
    expect(html).toContain('Dismiss')
  })

  it('renders the tour sheet inside a native dialog with where-to-click path and Show me where', () => {
    const noop = () => undefined
    const html = renderToStaticMarkup(<WhatsNewSheet items={ITEMS} onVisitTab={noop} onMarkSeen={noop} onClose={noop} />)
    expect(html).toMatch(/^<dialog[^>]*class="sheet"/)
    expect(html).toContain('Step 1 of 2')
    expect(html).toContain('Pick any day')
    expect(html).toContain('Timeline &gt; Date pill')
    expect(html).toContain('Show me where')
    expect(html).toContain('Next')
    expect(html).toContain('Skip all')
  })
})
