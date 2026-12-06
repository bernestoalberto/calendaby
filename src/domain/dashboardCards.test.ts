import { describe, expect, it } from 'vitest'
import {
  applyDashboardSelection,
  DEFAULT_DASHBOARD_CARDS,
  MAX_DASHBOARD_CARDS,
  moveDashboardCard,
  selectedDashboardCards,
} from './dashboardCards'
import { TABLE_CARD_ORDER, TABLE_CARDS } from './todayCards.test-util'

describe('dashboardCards', () => {
  it('returns enabled dashboard cards in order up to 4', () => {
    const cards = TABLE_CARDS.map((c) => ({
      ...c,
      enabled: DEFAULT_DASHBOARD_CARDS.includes(c.id),
    }))
    expect(selectedDashboardCards(cards, TABLE_CARD_ORDER)).toEqual(['feed', 'diaper', 'sleep', 'nap'])
  })

  it('caps selected cards at MAX_DASHBOARD_CARDS (4)', () => {
    const cards = TABLE_CARDS.map((c) => ({ ...c, enabled: true }))
    expect(selectedDashboardCards(cards, TABLE_CARD_ORDER)).toHaveLength(MAX_DASHBOARD_CARDS)
  })

  it('reorders dashboard slots without moving other Today cards', () => {
    const next = applyDashboardSelection(TABLE_CARD_ORDER, ['activity', 'sleep', 'feed'])
    expect(next[0]).toBe('sayIt')
    expect(next.at(-1)).toBe('handoff')
    const dashboardSlice = next.filter((id) => ['feed', 'diaper', 'sleep', 'nap', 'med', 'activity'].includes(id))
    expect(dashboardSlice.slice(0, 3)).toEqual(['activity', 'sleep', 'feed'])
  })

  it('moves a selected card up or down within the selection', () => {
    expect(moveDashboardCard(['feed', 'diaper', 'sleep', 'nap'], 'sleep', -1)).toEqual(['feed', 'sleep', 'diaper', 'nap'])
    expect(moveDashboardCard(['feed', 'diaper', 'sleep', 'nap'], 'feed', -1)).toEqual(['feed', 'diaper', 'sleep', 'nap'])
    expect(moveDashboardCard(['feed', 'diaper', 'sleep', 'nap'], 'nap', 1)).toEqual(['feed', 'diaper', 'sleep', 'nap'])
  })
})
