/** Most sleep is logged after the fact, so the time is asked for when Sleep or Wake is tapped. */
export type SleepPhase = 'start' | 'end'

const MINUTE = 60_000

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
