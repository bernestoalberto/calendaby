import type { ActivityType } from '../domain/activities'
import type { BabyEvent, DraftEvent } from '../domain/events'

/** Props of the Activity tab. */
export interface ActivityProps {
  baby: string
  events: BabyEvent[]
  now: number
  types: ActivityType[]
  /** One-tap lengths, from the database. */
  quickMinutes: number[]
  /** Daily tummy time goal in minutes; chosen by the parent, not medical advice. */
  goalMin: number
  onGoal: (minutes: number) => void
  onLog: (draft: DraftEvent) => void
  onEdit: (events: BabyEvent[]) => void
}
