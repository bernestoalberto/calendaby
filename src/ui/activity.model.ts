import type { ActivityType } from '../domain/activities'
import type { BabyEvent, DraftEvent } from '../domain/events'
import type { TimingConfig } from '../domain/timingConfig.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackerTimerMap } from '../domain/trackerTimers.model'

/** Props of the Activity tab. */
export interface ActivityProps {
  baby: string
  events: BabyEvent[]
  now: number
  types: ActivityType[]
  trackers?: TrackerDef[]
  trackerTimers?: TrackerTimerMap
  activeChildId?: string
  onStartTrackerTimer?: (trackerId: string) => void
  onStopTrackerTimer?: (tracker: TrackerDef) => void
  onCancelTrackerTimer?: (trackerId: string) => void
  /** One-tap lengths, from the database. */
  quickMinutes: number[]
  /** Daily tummy time goal in minutes; chosen by the parent, not medical advice. */
  goalMin: number
  timing?: Pick<TimingConfig, 'activityRecentCount' | 'activityHistoryDays'>
  asleep?: boolean
  onToggleSleep?: () => void
  onGoal: (minutes: number) => void
  onLog: (draft: DraftEvent) => void
  onEdit: (events: BabyEvent[]) => void
  onManageTrackers?: () => void
  /** Switches to the Profile tab with its "Dashboard cards" section open (the "Dashboard cards" button). */
  onCustomize?: () => void
}

/** One row of the Activity tab's recent list; trackers name a renamed tracker's entry by its current label. */
export interface RecentActivityRowProps {
  e: BabyEvent
  types: ActivityType[]
  trackers?: TrackerDef[]
  onEdit: (events: BabyEvent[]) => void
}
