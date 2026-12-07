import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { CardId } from '../domain/cardOrder'
import { applyDashboardSelection, selectedDashboardCards } from '../domain/dashboardCards'
import { TABLE_CARD_ORDER, TABLE_CARDS } from '../domain/todayCards.test-util'
import { DashboardCardsConfig } from './DashboardCardsConfig'

describe('DashboardCardsConfig flow', () => {
  it('allows unselecting the 4th card and selecting an extra option (med / activity / trackers)', () => {
    let cards = TABLE_CARDS.map((c) => (c.id === 'med' ? { ...c, enabled: false } : { ...c }))
    let order = [...TABLE_CARD_ORDER]

    expect(selectedDashboardCards(cards, order)).toEqual(['feed', 'diaper', 'sleep', 'nap'])

    // Unselect the 4th card (nap)
    const afterUnselect: CardId[] = ['feed', 'diaper', 'sleep']
    cards = cards.map((c) => (afterUnselect.includes(c.id) ? { ...c, enabled: true } : c.id === 'nap' || c.id === 'med' || c.id === 'activity' || c.id === 'trackers' ? { ...c, enabled: false } : c))
    order = applyDashboardSelection(order, afterUnselect)

    expect(selectedDashboardCards(cards, order)).toEqual(['feed', 'diaper', 'sleep'])

    const htmlAt3 = renderToStaticMarkup(
      <DashboardCardsConfig cards={cards} order={order} featureOn={() => true} onSave={() => undefined} onReset={() => undefined} />,
    )
    expect(htmlAt3).toContain('3/4 selected')
    expect(htmlAt3).not.toMatch(/<input[^>]*disabled[^>]*>\s*<span[^>]*><b>Last activity<\/b>/)

    // Select an extra option (activity)
    const afterSelect: CardId[] = ['feed', 'diaper', 'sleep', 'activity']
    cards = cards.map((c) => (c.id === 'activity' ? { ...c, enabled: true } : c))
    order = applyDashboardSelection(order, afterSelect)

    expect(selectedDashboardCards(cards, order)).toEqual(['feed', 'diaper', 'sleep', 'activity'])
  })
})
