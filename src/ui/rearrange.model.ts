import type { CardId } from '../domain/cardOrder.model'
import type { TodayCardRow } from '../domain/todayCards.model'

export interface Drag {
  id: CardId
  pointerId: number
  startY: number
  startScroll: number
  y: number
  offset: number
  /** The card the dragged one would land before; null is the end, undefined is where it already is. */
  before?: CardId | null
}

export interface RearrangeProps {
  order: CardId[]
  visible: ReadonlySet<CardId>
  /** The today_card rows the names come from. */
  cards: readonly TodayCardRow[]
  onChange: (order: CardId[]) => void
  onReset: () => void
  onDone: () => void
}
