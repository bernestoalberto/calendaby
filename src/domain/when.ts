import { minutesAgo } from './sleepWhen'

/** How a parent said when something happened. Null (nothing chosen) means now. */
export type When = { ago: number } | { clock: string } | { at: number }

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/
const SLACK = 60_000

/**
 * The moment meant, or undefined for an empty or impossible clock time.
 * A clock time falls on `day`, or the day before when that would be past `notAfter`,
 * so a time earlier today or last night needs no date.
 */
export function resolveWhen(when: When | null, now: number, { day = now, notAfter = now }: { day?: number; notAfter?: number } = {}): number | undefined {
  if (when === null) return now
  if ('at' in when) return when.at
  if ('ago' in when) return minutesAgo(now, when.ago)
  const match = CLOCK.exec(when.clock)
  if (!match) return undefined
  const d = new Date(day)
  d.setHours(Number(match[1]), Number(match[2]), 0, 0)
  // A calendar day back, not 24 hours, so the clock time survives a daylight-saving change.
  if (d.getTime() > notAfter + SLACK) d.setDate(d.getDate() - 1)
  return d.getTime()
}
