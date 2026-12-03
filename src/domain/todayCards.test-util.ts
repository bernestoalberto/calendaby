import type { CardId } from './cardOrder'
import { parseTodayCardRow, type TodayCardRow } from './todayCards.model'
import { DEFAULT_TODAY_CARDS } from './todayCards.seed'

/** The rows a fresh today_card table gives, in its sort order. Tests pass this where the app passes store.todayCards(). */
export const TABLE_CARDS: readonly TodayCardRow[] = DEFAULT_TODAY_CARDS.toSorted((a, b) => a.sort - b.sort).flatMap(
  (c) => parseTodayCardRow({ ...c, enabled: 1 }) ?? [],
)

/** The card ids of TABLE_CARDS, in order. */
export const TABLE_CARD_ORDER: readonly CardId[] = TABLE_CARDS.map((c) => c.id)

/** TABLE_CARDS with one row changed, for tests about a parent's or a later seed's edit. */
export function withCard(id: CardId, patch: Partial<TodayCardRow>): TodayCardRow[] {
  return TABLE_CARDS.map((c) => (c.id === id ? { ...c, ...patch } : c))
}
