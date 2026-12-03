import type { BabyEvent } from './events.js'

type SleepEvent = Extract<BabyEvent, { kind: 'sleep' }>

/** A sleep session as the entries that make it up. */
export interface SleepPair {
  start: SleepEvent
  end?: SleepEvent
}
