export const DAY_MS = 24 * 3_600_000

/** Look-back for the baby's current rhythm: wake windows, feed gaps. */
export const RECENT_DAYS_MS = 3 * DAY_MS

/** Look-back for habits that need more samples: nap lengths, bedtimes. */
export const PAST_WEEK_MS = 7 * DAY_MS
