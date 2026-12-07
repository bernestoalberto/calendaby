import type { ActivityType } from './activities'
import type { BabyEvent } from './events'
import type { Schedule } from './schedule'
import type { Unit } from '../ui/time'

export interface YearReviewInput {
  events: readonly BabyEvent[]
  year: number
  unit: Unit
  schedule: Schedule
  activityTypes: readonly ActivityType[]
}

export interface YearReview {
  year: number
  totalEvents: number
  activeDays: number
  longestStreakDays: number
  busiestMonth?: { label: string; count: number }
  topCaregiver?: { name: string; count: number }
  sleep: {
    totalMinutes: number
    naps: number
    longestStretchMin: number
    longestStretchAt?: number
  }
  feeding: {
    feeds: number
    bottleMl: number
    nursingMinutes: number
    pumpMl: number
  }
  diapers: {
    changes: number
    wet: number
    dirty: number
    both: number
  }
  activities: {
    totalMinutes: number
    topActivity?: { label: string; minutes: number }
    milestonesYes: number
    vaccines: number
  }
  growth: {
    measurements: number
    weightDeltaText?: string
    lengthDeltaText?: string
  }
}
