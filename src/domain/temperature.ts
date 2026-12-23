import { LOW_TEMPERATURE_FLAG_ID, screen } from '../knowledge/red-flags.js'
import type { RedFlag } from '../knowledge/red-flags.model.js'
import type { DraftEvent } from './events.js'
import type { TemperatureBand, TemperatureLimits } from './temperature.model.js'

/** The built-in number tracker temperatures are logged on (seed `temperatureTracker-v1`). */
export const TEMPERATURE_TRACKER_ID = 'temperature'

/** The reading buttons the seeded tracker starts with, in °F. */
export const TEMPERATURE_QUICK_PICKS: readonly number[] = [97.5, 98.6, 99.5, 100.4, 101.5, 103]

/** The fever line the cited red flags use, in each unit. Fixed: no setting moves it. */
const FEVER_FAHRENHEIT = 100.4
const FEVER_CELSIUS = 38
const FEVER_WORD = 'fever'

/** The low and warm lines are the app's own choice, not medical limits. */
export const DEFAULT_TEMPERATURE_LIMITS: TemperatureLimits = { lowF: 97, warmF: 99.5, lowC: 36.1, warmC: 37.5 }

/** The per-phone `settings` keys of the limits (never shared_setting). */
export const TEMPERATURE_LIMIT_KEYS: Readonly<Record<keyof TemperatureLimits, string>> = {
  lowF: 'tempLowF',
  warmF: 'tempWarmF',
  lowC: 'tempLowC',
  warmC: 'tempWarmC',
}

/** Below any real body reading in °C or °F, so a half-typed "10" of "100.4" is not judged yet. */
const MIN_PLAUSIBLE_READING = 30

/** The typed text as a reading, or undefined while it is empty, not a number or too low to be one. */
export function plausibleReading(typed: string): number | undefined {
  const value = Number(typed)
  return Number.isFinite(value) && value >= MIN_PLAUSIBLE_READING ? value : undefined
}

/** The unit text says Celsius when it holds a C (°C, C, celsius); anything else is read as Fahrenheit. */
function isCelsius(unit: string | undefined): boolean {
  return /c/i.test(unit ?? '')
}

/** Compares a reading in its own unit, unrounded, so converting can never move it across a line. */
export function temperatureBand(value: number, unit: string | undefined, limits: TemperatureLimits = DEFAULT_TEMPERATURE_LIMITS): TemperatureBand {
  const [low, warm, fever] = isCelsius(unit) ? [limits.lowC, limits.warmC, FEVER_CELSIUS] : [limits.lowF, limits.warmF, FEVER_FAHRENHEIT]
  if (value >= fever) return 'fever'
  if (value >= warm) return 'warm'
  return value < low ? 'low' : 'normal'
}

function storedNumber(raw: string | undefined, fallback: number): number {
  const n = raw?.trim() ? Number(raw) : Number.NaN
  return Number.isFinite(n) ? n : fallback
}

/** Reads the low and warm limits; a unit whose limits are not low < warm < fever goes back to its defaults. */
export function parseTemperatureLimits(read: (key: string) => string | undefined): TemperatureLimits {
  const stored = (field: keyof TemperatureLimits) => storedNumber(read(TEMPERATURE_LIMIT_KEYS[field]), DEFAULT_TEMPERATURE_LIMITS[field])
  const [lowF, warmF, lowC, warmC] = [stored('lowF'), stored('warmF'), stored('lowC'), stored('warmC')]
  return {
    ...DEFAULT_TEMPERATURE_LIMITS,
    ...(lowF < warmF && warmF < FEVER_FAHRENHEIT ? { lowF, warmF } : {}),
    ...(lowC < warmC && warmC < FEVER_CELSIUS ? { lowC, warmC } : {}),
  }
}

/** The cited note for a fever or a low reading just logged, or undefined for any other reading or entry. */
export function feverNote(
  draft: DraftEvent,
  ageWeeks: number | undefined,
  redFlags: readonly RedFlag[],
  limits: TemperatureLimits = DEFAULT_TEMPERATURE_LIMITS,
): RedFlag | undefined {
  if (draft.kind !== 'track' || draft.trackerId !== TEMPERATURE_TRACKER_ID) return undefined
  const band = temperatureBand(draft.value, draft.unit, limits)
  if (band === 'fever') return screen(FEVER_WORD, ageWeeks, redFlags).flags.find((f) => f.id.startsWith(FEVER_WORD))
  if (band !== 'low') return undefined
  return redFlags.find((f) => f.id === LOW_TEMPERATURE_FLAG_ID && (ageWeeks === undefined || (ageWeeks >= f.from && ageWeeks < f.to)))
}
