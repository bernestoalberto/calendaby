import type { ActivityType } from '../domain/activities'
import type { BabyEvent, DraftEvent } from '../domain/events'
import type { TimingConfig } from '../domain/timingConfig.model'
import type { TrackerDef } from '../domain/trackerStore.model'

/** Props of the Activity tab. */
export interface ActivityProps {
  baby: string
  events: BabyEvent[]
  now: number
  types: ActivityType[]
  trackers?: TrackerDef[]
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
}
