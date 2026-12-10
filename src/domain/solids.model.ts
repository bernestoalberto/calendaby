import type { SOURCES } from '../knowledge/sources.js'
import type { BabyEvent } from './events.js'

/** A feed entry: bottle, breast or solids. */
export type FeedEvent = Extract<BabyEvent, { kind: 'feed' }>

/** Solids age thresholds and advice texts, read from SQLite `settings` (seed `solids-v1`). */
export type SolidsConfig = {
  readonly minMonths: number
  readonly readyMonths: number
  readonly cardMaxMonths: number
  readonly tooEarlyText: string
  readonly earlyText: string
  readonly headControlText: string
}

type SolidsAdviceId = 'tooEarly' | 'early' | 'headControl'

/** A note only: solids advice never blocks a log; the parent decides. */
export type SolidsAdvice = {
  readonly id: SolidsAdviceId
  readonly text: string
  readonly source: keyof typeof SOURCES
}
