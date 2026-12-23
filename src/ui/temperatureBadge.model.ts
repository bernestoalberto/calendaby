import type { TemperatureBand } from '../domain/temperature.model'

export interface TemperatureBadgeProps {
  trackerId: string | undefined
  value: number
  unit: string | undefined
}

/** A reading's band and the word that always goes with its colour. */
export interface TemperatureTint {
  band: TemperatureBand
  word: string
}

/** Spread onto a quick-pick button: its colour, and a name that says the band. */
export interface TemperatureTintProps {
  'aria-label'?: string
  'data-temp-band'?: TemperatureBand
}
