import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TodayCard } from './TodayCard'

const nothing = () => {}
const base = { tone: 'feed' as const, icon: createElement('svg'), title: 'Last Feed' }
const draw = (props: Parameters<typeof TodayCard>[0]) => renderToStaticMarkup(createElement(TodayCard, props))

describe('TodayCard', () => {
  it('draws logo, title, badge, body and actions in that order, named by its title', () => {
    const html = draw({ ...base, badge: 'ago', children: createElement('p', null, 'body'), actions: [{ label: 'Bottle', onClick: nothing }] })
    expect(html).toMatch(
      /^<article class="card today-card" aria-labelledby="([^"]+)"><header class="card-top"><span class="round-icon card-logo feed" aria-hidden="true"><svg><\/svg><\/span><h3 id="\1" class="card-title">Last Feed<\/h3><span class="card-badge">ago<\/span><\/header><p>body<\/p><footer class="card-actions"><button type="button" class="card-action">Bottle<\/button><\/footer><\/article>$/,
    )
  })

  it('has no footer without actions', () => {
    expect(draw({ ...base, actions: [] })).not.toContain('<footer')
    expect(draw(base)).not.toContain('<footer')
  })

  it('passes through the section look, role and label', () => {
    const html = draw({ ...base, className: 'nap', section: { 'data-sec': 'nap', 'data-look': 'solid' }, role: 'alert', label: 'Watch' })
    // An article may not take the alert role, so a card with a role is a section.
    expect(html).toContain('<section class="card today-card nap" role="alert" aria-label="Watch" data-sec="nap" data-look="solid">')
    expect(html).not.toContain('aria-labelledby')
  })
})
