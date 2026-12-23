import type { CardId } from './cardOrder.model'
import { parseTodayCardRow, type TodayCardRow, type TodayCardSeedRow } from './todayCards.model'
import { DEFAULT_TODAY_CARDS, TODAY_CARDS_V7, TODAY_CARDS_V8, TODAY_CARDS_V9, TODAY_CARDS_V10 } from './todayCards.seed'

const ALL_SEEDED_CARDS: readonly TodayCardSeedRow[] = [
  ...DEFAULT_TODAY_CARDS,
  ...TODAY_CARDS_V7,
  ...TODAY_CARDS_V8,
  ...TODAY_CARDS_V9,
  ...TODAY_CARDS_V10,
  { sort: 75, id: 'activity', label: 'Last activity', size: 'half', features: 'activities' },
  { sort: 85, id: 'trackers', label: 'Pinned trackers', size: 'full', features: 'activities' },
]

/** The rows a fresh today_card table gives, in its sort order. Tests pass this where the app passes store.todayCards(). */
export const TABLE_CARDS: readonly TodayCardRow[] = ALL_SEEDED_CARDS.toSorted((a, b) => a.sort - b.sort).flatMap(
  (c) => parseTodayCardRow({ ...c, ...(c.id === 'sleep' ? { label: 'Sleep', size: 'full' } : {}), enabled: c.id === 'activity' ? 0 : 1 }) ?? [],
)

/** The card ids of TABLE_CARDS, in order. */
export const TABLE_CARD_ORDER: readonly CardId[] = TABLE_CARDS.map((c) => c.id)

/** TABLE_CARDS with one row changed, for tests about a parent's or a later seed's edit. */
export function withCard(id: CardId, patch: Partial<TodayCardRow>): TodayCardRow[] {
  return TABLE_CARDS.map((c) => (c.id === id ? { ...c, ...patch } : c))
}
