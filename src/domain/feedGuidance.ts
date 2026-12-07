import type { BabyEvent } from './events'
import type { FeedAgeBand, FeedGuidance } from './feedGuidance.model'
import type { Unit } from '../ui/time'

export const MIN_FEED = { oz: 1, ml: 30 } as const
export const MAX_FEED = { oz: 8, ml: 240 } as const

const LB_PER_G = 1 / 453.59237
const ML_PER_OZ = 30
const OZ_PER_LB_PER_DAY = 2.5

function roundStep(value: number, unit: Unit): number {
  return unit === 'oz' ? Math.round(value * 2) / 2 : Math.round(value / 10) * 10
}

export function clampFeedAmount(value: number, unit: Unit): number {
  const rounded = roundStep(value, unit)
  return Math.min(MAX_FEED[unit], Math.max(MIN_FEED[unit], rounded))
}

export function latestWeightG(events: readonly BabyEvent[] | undefined): number | undefined {
  if (!events) return undefined
  const latest = events.findLast((e): e is Extract<BabyEvent, { kind: 'measure' }> => e.kind === 'measure' && e.weightG !== undefined)
  return latest?.weightG
}

function bandForWeeks(ageWeeks: number, bands: readonly FeedAgeBand[]): FeedAgeBand {
  return bands.find((b) => ageWeeks < b.maxWeeks) ?? bands.at(-1)!
}

function toUnit(oz: number, unit: Unit): number {
  const raw = unit === 'oz' ? oz : oz * ML_PER_OZ
  return clampFeedAmount(raw, unit)
}

function formatRange(min: number, max: number, suggested: number, unit: Unit): string {
  const suffix = unit === 'oz' ? 'oz' : 'mL'
  return `${min}–${max} ${suffix} (suggested ${suggested} ${suffix})`
}

function defaultGuidance(unit: Unit): FeedGuidance {
  const min = MIN_FEED[unit]
  const max = MAX_FEED[unit]
  const suffix = unit === 'oz' ? 'oz' : 'mL'
  return { min, max, suggested: toUnit(4, unit), unit, basis: 'default', note: `Allowed range: ${min}–${max} ${suffix}` }
}

function ozRange(band: FeedAgeBand, hasAge: boolean, weightG: number | undefined): { minOz: number; maxOz: number; suggestedOz: number } {
  let minOz = hasAge ? band.minOz : MIN_FEED.oz
  let maxOz = hasAge ? band.maxOz : MAX_FEED.oz
  let suggestedOz = band.suggestedOz

  if (weightG !== undefined) {
    const fromWeightOz = (weightG * LB_PER_G * OZ_PER_LB_PER_DAY) / band.feedsPerDay
    suggestedOz = hasAge ? Math.min(maxOz, Math.max(minOz, fromWeightOz)) : fromWeightOz
    if (!hasAge) {
      minOz = Math.max(MIN_FEED.oz, fromWeightOz - 1)
      maxOz = Math.min(MAX_FEED.oz, fromWeightOz + 1)
    }
  }
  return { minOz, maxOz, suggestedOz }
}

/**
 * Computes recommended bottle feed range and suggested amount in `1–8 oz` (`30–240 mL`),
 * tailored by the baby's age (weeks) and latest logged weight when available.
 */
export function feedGuidance({
  ageWeeks,
  weightG,
  unit,
  bands,
}: {
  ageWeeks?: number
  weightG?: number
  unit: Unit
  bands?: readonly FeedAgeBand[]
}): FeedGuidance {
  const validAge = ageWeeks !== undefined && Number.isFinite(ageWeeks) && ageWeeks >= 0 ? ageWeeks : undefined
  const validWeight = weightG !== undefined && Number.isFinite(weightG) && weightG > 0 ? weightG : undefined

  if ((validAge === undefined && validWeight === undefined) || !bands || bands.length === 0) {
    return defaultGuidance(unit)
  }

  const band = validAge === undefined ? bands[Math.floor(bands.length / 2)]! : bandForWeeks(validAge, bands)
  const { minOz, maxOz, suggestedOz } = ozRange(band, validAge !== undefined, validWeight)

  const min = toUnit(minOz, unit)
  const max = toUnit(maxOz, unit)
  const suggested = Math.min(max, Math.max(min, toUnit(suggestedOz, unit)))
  const basis = resolveBasis(validAge !== undefined, validWeight !== undefined)
  return { min, max, suggested, unit, basis, note: `${BASIS_LABEL[basis]}: ${formatRange(min, max, suggested, unit)}` }
}

const BASIS_LABEL: Record<'weight_and_age' | 'age' | 'weight', string> = {
  weight_and_age: 'Typical for age & weight',
  age: 'Typical for age',
  weight: 'Typical for weight',
}

function resolveBasis(hasAge: boolean, hasWeight: boolean): 'weight_and_age' | 'age' | 'weight' {
  if (hasAge && hasWeight) return 'weight_and_age'
  if (hasAge) return 'age'
  return 'weight'
}
