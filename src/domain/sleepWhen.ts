import { formatMinutes } from './summary.js'

/** Most sleep is logged after the fact, so the time is asked for when Sleep or Wake is tapped. */
export type SleepPhase = 'start' | 'end'

const MINUTE = 60_000

/** Seed value, and the fallback when the stored limit is unreadable. */
export const DEFAULT_SLEEP_LIMIT_HOURS = '13'

/** A typed limit as whole hours from 1 to 24, or undefined when it must not be saved. */
export function parseSleepLimit(value: string): number | undefined {
  const hours = Number(value)
  return Number.isInteger(hours) && hours >= 1 && hours <= 24 ? hours : undefined
}

/** A stretch past the limit is more likely a missed wake-up than real sleep. A warning, not a reason to refuse the save. */
export function sleepLengthWarning(start: number | undefined, end: number | undefined, limitH: number): string | undefined {
  if (start === undefined || end === undefined) return undefined
  const minutes = Math.floor((end - start) / MINUTE)
  if (!(minutes > limitH * 60)) return undefined
  return `That is ${formatMinutes(minutes)} of sleep, longer than ${limitH} hours. Check the times.`
}
/** The moment "N minutes ago" means. */
export function minutesAgo(now: number, minutes: number): number {
  return now - minutes * MINUTE
}

/**
 * Why a fell-asleep or wake-up time cannot be saved, or undefined when it can.
 * A wake-up has to be after the sleep it ends; neither may be in the future.
 */
export function sleepTimeProblem(phase: SleepPhase, at: number | undefined, now: number, startedAt?: number): string | undefined {
  if (at === undefined || Number.isNaN(at)) return 'Enter a valid time'
  if (at > now + MINUTE) return 'That time is in the future'
  if (phase === 'end' && startedAt !== undefined && at <= startedAt) return 'The wake-up has to be after falling asleep'
  return undefined
}
