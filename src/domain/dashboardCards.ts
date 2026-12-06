import type { CardId } from './cardOrder'
import type { TodayCardRow } from './todayCards.model'

export const MAX_DASHBOARD_CARDS = 4

export const DASHBOARD_CARD_IDS: readonly CardId[] = ['feed', 'diaper', 'sleep', 'nap', 'med', 'activity', 'trackers']

export const DEFAULT_DASHBOARD_CARDS: readonly CardId[] = ['feed', 'diaper', 'sleep', 'nap']

const DASHBOARD_SET = new Set<CardId>(DASHBOARD_CARD_IDS)

/** Enabled dashboard cards in their current display order, capped at MAX_DASHBOARD_CARDS. */
export function selectedDashboardCards(cards: readonly TodayCardRow[], order: readonly CardId[]): CardId[] {
  const enabled = new Set(cards.filter((c) => c.enabled && DASHBOARD_SET.has(c.id)).map((c) => c.id))
  const inOrder = order.filter((id) => enabled.has(id))
  for (const id of DASHBOARD_CARD_IDS) {
    if (enabled.has(id) && !inOrder.includes(id)) inOrder.push(id)
  }
  return inOrder.slice(0, MAX_DASHBOARD_CARDS)
}

/**
 * Places `selected` (in its chosen order) into the dashboard slots of `order`,
 * followed by any unselected dashboard cards, while keeping all other cards in place.
 */
export function applyDashboardSelection(order: readonly CardId[], selected: readonly CardId[]): CardId[] {
  const capped = selected.filter((id) => DASHBOARD_SET.has(id)).slice(0, MAX_DASHBOARD_CARDS)
  const queue: CardId[] = [...capped, ...DASHBOARD_CARD_IDS.filter((id) => !capped.includes(id))]
  let idx = 0
  return order.map((id) => (DASHBOARD_SET.has(id) ? (queue[idx++] ?? id) : id))
}

/** Moves a selected dashboard card one step up (-1) or down (+1). */
export function moveDashboardCard(selected: readonly CardId[], id: CardId, step: -1 | 1): CardId[] {
  const index = selected.indexOf(id)
  const target = index + step
  if (index < 0 || target < 0 || target >= selected.length) return [...selected]
  const next = [...selected]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}
