import type { CardId } from '../domain/cardOrder'
import type { TodayCardRow } from '../domain/todayCards.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackerField } from '../domain/trackerSync.model'

export interface DashboardCardsConfigProps {
  cards: readonly TodayCardRow[]
  order: readonly CardId[]
  featureOn: (feature: string) => boolean
  onSave: (selected: CardId[]) => void
  onReset: () => void
  onManageTrackers?: () => void
  trackers?: readonly TrackerDef[]
  onUpdateTracker?: (trackerId: string, field: TrackerField, value: string) => Promise<void>
}
