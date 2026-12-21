import type { Unit } from '../ui/time'
import type { FeedMax } from './feedMax.model'

/** Where the limits are stored, in the per-phone `settings` table. */
export const FEED_MAX_KEYS = { oz: 'feedMaxOz', ml: 'feedMaxMl' } as const satisfies Record<Unit, string>

/** The starting limits (the `feedMax-v1` seed) and what parsing falls back to. */
export const DEFAULT_FEED_MAX: FeedMax = { oz: 12, ml: 360 }

/** What a saved entry can hold: the event schema stops at 400 mL, so 13 oz (about 390 mL) is the most a limit can be. */
export const FEED_MAX_CEILING: FeedMax = { oz: 13, ml: 400 }

/** The least a limit can be; the settings box takes its `min` from here. */
export const SMALLEST_FEED_MAX: FeedMax = { oz: 2, ml: 60 }

/** The limit typed for a unit, or undefined when it is not a number between the smallest and the ceiling. */
export function parseFeedMaxInput(raw: string, unit: Unit): number | undefined {
  const n = Number(raw.trim())
  const ok = raw.trim() !== '' && Number.isFinite(n) && n >= SMALLEST_FEED_MAX[unit] && n <= FEED_MAX_CEILING[unit]
  if (!ok) return undefined
  return unit === 'oz' ? Math.round(n * 2) / 2 : Math.round(n)
}

/** The stored limits; a missing or unreadable one is the default. */
export function parseFeedMax(read: (key: string) => string | undefined): FeedMax {
  return {
    oz: parseFeedMaxInput(read(FEED_MAX_KEYS.oz) ?? '', 'oz') ?? DEFAULT_FEED_MAX.oz,
    ml: parseFeedMaxInput(read(FEED_MAX_KEYS.ml) ?? '', 'ml') ?? DEFAULT_FEED_MAX.ml,
  }
}
