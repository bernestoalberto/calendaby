import type { Unit } from '../ui/time'

type FeedGuidanceBasis = 'weight_and_age' | 'age' | 'weight' | 'default'

export interface FeedAgeBand {
  maxWeeks: number
  minOz: number
  maxOz: number
  suggestedOz: number
  feedsPerDay: number
}

export interface FeedGuidance {
  min: number
  max: number
  suggested: number
  unit: Unit
  basis: FeedGuidanceBasis
  note: string
}
