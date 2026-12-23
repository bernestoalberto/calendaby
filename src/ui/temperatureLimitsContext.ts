import { createContext, useContext } from 'react'
import { DEFAULT_TEMPERATURE_LIMITS, TEMPERATURE_TRACKER_ID, temperatureBand } from '../domain/temperature'
import type { TemperatureBand, TemperatureLimits } from '../domain/temperature.model'
import type { TemperatureBadgeProps, TemperatureTint, TemperatureTintProps } from './temperatureBadge.model'

const BAND_WORDS: Readonly<Record<TemperatureBand, string>> = {
  low: 'Low',
  normal: 'Normal',
  warm: 'Close to fever',
  fever: 'Fever',
}

/** The low and warm limits the app provides; without a provider a component uses the defaults, so it renders alone in tests. */
export const TemperatureLimitsContext = createContext<TemperatureLimits>(DEFAULT_TEMPERATURE_LIMITS)

/** Reads a value's band and word; undefined for every tracker but the built-in temperature one. */
export function useTemperatureTint(): (reading: TemperatureBadgeProps) => TemperatureTint | undefined {
  const limits = useContext(TemperatureLimitsContext)
  return ({ trackerId, value, unit }) => {
    if (trackerId !== TEMPERATURE_TRACKER_ID) return undefined
    const band = temperatureBand(value, unit, limits)
    return { band, word: BAND_WORDS[band] }
  }
}

/** The colour and spoken name of a quick-pick button; just the name when there is no band. */
export const tintProps = (tint: TemperatureTint | undefined, name: string): TemperatureTintProps =>
  tint ? { 'aria-label': `${name}, ${tint.word}`, 'data-temp-band': tint.band } : { 'aria-label': name }
