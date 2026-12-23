/** Where a reading falls: the badge colour and the note after logging both follow it. */
export type TemperatureBand = 'low' | 'normal' | 'warm' | 'fever'

/** Below `low` is low, from `warm` up is close to fever. Read from SQLite `settings` (seed `temperatureBands-v1`). */
export type TemperatureLimits = {
  readonly lowF: number
  readonly warmF: number
  readonly lowC: number
  readonly warmC: number
}
