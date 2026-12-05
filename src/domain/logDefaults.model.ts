import type { Unit } from '../ui/time'
import type { BabyEvent } from './events'

export interface LogDefaults {
  milk: 'breastmilk' | 'formula'
  amount: number | null
  med: string
  dose: string
  activity: string
  minutes: string
  pumpAmount: string
  pumpSide: 'left' | 'right' | 'both' | null
  pumpMinutes: string
}

export interface LogDefaultsInput {
  events: readonly BabyEvent[]
  unit: Unit
  defaultMed: string
  defaultActivity: string
  activityIds: ReadonlySet<string>
}
