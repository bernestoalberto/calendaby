import type { ActivityType } from '../domain/activities'
import type { BabyEvent } from '../domain/events'
import type { Schedule } from '../domain/schedule'
import type { Unit } from './time'

export interface YearReviewProps {
  baby: string
  now: number
  events: readonly BabyEvent[]
  unit: Unit
  schedule: Schedule
  activityTypes: readonly ActivityType[]
  onShare: (text: string) => void
  onClose: () => void
}

export interface ReviewSlide {
  id: string
  title: string
  stat: string
  details: readonly string[]
}
