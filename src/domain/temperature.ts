import { screen } from '../knowledge/red-flags.js'
import type { RedFlag } from '../knowledge/red-flags.model.js'
import type { DraftEvent } from './events.js'

/** The built-in number tracker temperatures are logged on (seed `temperatureTracker-v1`). */
export const TEMPERATURE_TRACKER_ID = 'temperature'

/** The reading buttons the seeded tracker starts with, in °F. */
export const TEMPERATURE_QUICK_PICKS: readonly number[] = [97.5, 98.6, 99.5, 100.4, 101.5, 103]

/** 100.4 F: the fever line the cited red flags use. */
const FEVER_CELSIUS = 38
const FAHRENHEIT_OFFSET = 32
const FAHRENHEIT_STEP = 1.8
const FEVER_WORD = 'fever'

/** The unit text says Celsius when it holds a C (°C, C, celsius); anything else is read as Fahrenheit. */
export function toCelsius(value: number, unit: string | undefined): number {
  return /c/i.test(unit ?? '') ? value : (value - FAHRENHEIT_OFFSET) / FAHRENHEIT_STEP
}

/** The cited call-the-pediatrician note for a fever just logged, or undefined for a normal reading or another entry. */
export function feverNote(draft: DraftEvent, ageWeeks: number | undefined, redFlags: readonly RedFlag[]): RedFlag | undefined {
  if (draft.kind !== 'track' || draft.trackerId !== TEMPERATURE_TRACKER_ID) return undefined
  if (toCelsius(draft.value, draft.unit) < FEVER_CELSIUS) return undefined
  return screen(FEVER_WORD, ageWeeks, redFlags).flags.find((f) => f.id.startsWith(FEVER_WORD))
}
