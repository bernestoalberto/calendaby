import type { BabyEvent } from './events.js'
import { answers } from './milestones.js'
import { DEFAULT_SOLIDS_CONFIG, SOLIDS_SETTING_KEYS } from './solids.seed.js'
import type { FeedEvent, SolidsAdvice, SolidsConfig } from './solids.model.js'

/** CDC 4-month checklist item "Holds head steady without support when you are holding them". */
export const HEAD_CONTROL_MILESTONE_ID = '4-movement-1'
const SOLIDS_SOURCE = 'cdcSolids'
const MIN_MONTHS_BOUNDS = [0, 12] as const
const READY_MONTHS_BOUNDS = [1, 12] as const
const CARD_MAX_MONTHS_BOUNDS = [1, 24] as const

function boundedInt(raw: string | undefined, [min, max]: readonly [number, number], fallback: number): number {
  const n = Number(raw)
  return raw !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

const textOr = (raw: string | undefined, fallback: string): string => (raw?.trim() ? raw : fallback)

/** Reads solids thresholds and texts from SQLite `settings`, falling back per key; out-of-order ages all fall back. */
export function parseSolidsConfig(read: (key: string) => string | undefined): SolidsConfig {
  const d = DEFAULT_SOLIDS_CONFIG
  const k = SOLIDS_SETTING_KEYS
  const minMonths = boundedInt(read(k.minMonths), MIN_MONTHS_BOUNDS, d.minMonths)
  const readyMonths = boundedInt(read(k.readyMonths), READY_MONTHS_BOUNDS, d.readyMonths)
  const cardMaxMonths = boundedInt(read(k.cardMaxMonths), CARD_MAX_MONTHS_BOUNDS, d.cardMaxMonths)
  const ordered = minMonths <= readyMonths && readyMonths <= cardMaxMonths
  return {
    minMonths: ordered ? minMonths : d.minMonths,
    readyMonths: ordered ? readyMonths : d.readyMonths,
    cardMaxMonths: ordered ? cardMaxMonths : d.cardMaxMonths,
    tooEarlyText: textOr(read(k.tooEarlyText), d.tooEarlyText),
    earlyText: textOr(read(k.earlyText), d.earlyText),
    headControlText: textOr(read(k.headControlText), d.headControlText),
  }
}

/** True when the latest answer to the head control milestone is "yes". */
export const hasHeadControl = (events: BabyEvent[]): boolean => answers(events).get(HEAD_CONTROL_MILESTONE_ID)?.state === 'yes'

/** Age advice for solids; never blocks a log. Undefined when there is nothing to say or no birth date. */
export function solidsAdvice(months: number | undefined, headControl: boolean, t: SolidsConfig): SolidsAdvice | undefined {
  if (months === undefined) return undefined
  if (months < t.minMonths) return { id: 'tooEarly', text: t.tooEarlyText, source: SOLIDS_SOURCE }
  if (months < t.readyMonths) return { id: 'early', text: t.earlyText, source: SOLIDS_SOURCE }
  if (!headControl) return { id: 'headControl', text: t.headControlText, source: SOLIDS_SOURCE }
  return undefined
}

const isSolidsFeed = (e: BabyEvent): boolean => e.kind === 'feed' && e.method === 'solids'

/** The milk of the latest feed that names one, so a solids entry never resets the bottle default. */
export const lastMilk = (events: readonly BabyEvent[]): FeedEvent['milk'] =>
  events.findLast((e): e is FeedEvent => e.kind === 'feed' && e.milk !== undefined)?.milk

/** How the latest milk feed was given (bottle or breast); solids entries are skipped. */
export const lastMilkFeedMethod = (events: readonly BabyEvent[]): FeedEvent['method'] | undefined =>
  events.findLast((e): e is FeedEvent => e.kind === 'feed' && e.method !== 'solids')?.method

/** The Today tip shows from `minMonths` to under `cardMaxMonths`, until solids are first logged. Hidden without a birth date. */
export function solidsTipShown(months: number | undefined, events: readonly BabyEvent[], t: SolidsConfig): boolean {
  if (months === undefined || months < t.minMonths || months >= t.cardMaxMonths) return false
  return !events.some(isSolidsFeed)
}
