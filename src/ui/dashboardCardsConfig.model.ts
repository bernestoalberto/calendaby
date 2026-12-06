import type { CardId } from '../domain/cardOrder'
import type { TodayCardRow } from '../domain/todayCards.model'

export interface DashboardCardsConfigProps {
  cards: readonly TodayCardRow[]
  order: readonly CardId[]
  featureOn: (feature: string) => boolean
  onSave: (selected: CardId[]) => void
  onReset: () => void
  onManageTrackers?: () => void
}
