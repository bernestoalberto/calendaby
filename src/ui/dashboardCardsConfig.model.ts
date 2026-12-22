import type { FeedChipConfig } from '../domain/feedChips.model'
import type { Unit } from './time'
import type { CardId } from '../domain/cardOrder.model'
import type { TodayCardRow } from '../domain/todayCards.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackerField } from '../domain/trackerSync.model'

/** The Feed card's quick row, as the settings screen edits it. */
export interface FeedChipsSettings {
  config: FeedChipConfig
  unit: Unit
  /** The first few of these show when the parent has not typed their own list. */
  quickPicks: readonly string[]
  onChange: (patch: Partial<FeedChipConfig>) => void
}

export interface DashboardCardsConfigProps {
  feedChips?: FeedChipsSettings
  cards: readonly TodayCardRow[]
  order: readonly CardId[]
  featureOn: (feature: string) => boolean
  onSave: (selected: CardId[]) => void
  onReset: () => void
  onManageTrackers?: () => void
  trackers?: readonly TrackerDef[]
  onUpdateTracker?: (trackerId: string, field: TrackerField, value: string) => Promise<void>
}
