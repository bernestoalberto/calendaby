import { formatWakeWindows, parseSchedule, type WakeWindows } from '../domain/schedule'

// Writing an unchanged shared setting marks it edited, which would override the family's value on the next sync.

/** The value to save, or undefined when it matches what is already stored. */
export function changedWakeWindows(saved: string, next: WakeWindows): string | undefined {
  const value = formatWakeWindows(next)
  return value === formatWakeWindows(parseSchedule({ wakeWindows: saved }).wakeWindows) ? undefined : value
}

/** The value to save, or undefined when it matches what is already stored. */
export function changedNapLength(saved: string, next: number | null): string | undefined {
  const current = parseSchedule({ napLength: saved }).napLength
  if (next === current) return undefined
  return next === null ? '' : String(next)
}
