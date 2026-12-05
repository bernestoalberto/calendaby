import { addDays, startOfDay } from './analytics.js'

/** A full date from a native date input; anything shorter is a half-typed value and is ignored. */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/
/** Earliest year the day picker commits. A desktop date input reports each half-typed year (0002, 0020, 0202),
 *  so anything earlier is treated as typing in progress, not a day to jump to. */
export const MIN_PICK_YEAR = 2000
const MONTH_OFFSET = 1
const LAST_MS_OF_DAY = 1

/** Reads an input's 'YYYY-MM-DD' as a local calendar day, clamped so a future day becomes today. */
export function pickDay(value: string, now: number): number | null {
  const match = ISO_DATE.exec(value)
  if (!match) return null
  const [year, month, day] = match.slice(1).map(Number)
  if (year < MIN_PICK_YEAR) return null
  const date = new Date(year, month - MONTH_OFFSET, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - MONTH_OFFSET || date.getDate() !== day) return null
  return Math.min(startOfDay(date.getTime()), startOfDay(now))
}

/** The instant a day's totals run to: its last millisecond, or now while it is today. */
export function summaryEnd(day: number, now: number): number {
  return Math.min(addDays(day, 1) - LAST_MS_OF_DAY, now)
}
