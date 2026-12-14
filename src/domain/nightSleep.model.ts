import type { BabyEvent } from './events.js'

export type SleepEvent = Extract<BabyEvent, { kind: 'sleep' }>

export interface NightSleepConfig {
  enabled: boolean
  /** How long after day start a night with no wake entry waits before the app records the wake itself. */
  endGraceMin: number
  /** How many past nights are filled in when the app was closed. */
  lookbackNights: number
}

export interface PlannedNightSleep {
  /** Fixed per child and night, so two phones plan the same entry and a sync merges them. */
  id: string
  at: number
  phase: 'start' | 'end'
}
