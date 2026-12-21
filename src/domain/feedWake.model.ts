import type { DraftEvent } from './events.js'
import type { Schedule } from './schedule.js'

export interface FeedWakeInput {
  drafts: readonly DraftEvent[]
  /** When the sleep in progress began; undefined while the baby is awake. */
  asleepSince: number | undefined
  now: number
  schedule: Schedule
}
