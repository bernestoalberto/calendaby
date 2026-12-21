import type { DraftEvent } from './events'
import type { FeedWakeInput } from './feedWake.model.js'
import { isDaytime } from './schedule'

const feedsFromBreastOrBottle = (d: DraftEvent): d is Extract<DraftEvent, { kind: 'feed' }> => d.kind === 'feed' && d.method !== 'solids'

/**
 * A bottle or nursing feed given during the day ends the sleep in progress at the feed's start. A night feed (a dream
 * feed) does not, so it never breaks the night's sleep. Returns the wake entry to save with the feed, or nothing.
 */
export function wakeForFeed({ drafts, asleepSince, now, schedule }: FeedWakeInput): DraftEvent[] {
  if (asleepSince === undefined) return []
  if (drafts.some((d) => d.kind === 'sleep' && d.phase === 'end')) return []
  const first = drafts
    .filter(feedsFromBreastOrBottle)
    .filter((f) => f.at > asleepSince && f.at <= now && isDaytime(f.at, schedule))
    .toSorted((a, b) => a.at - b.at)[0]
  return first ? [{ kind: 'sleep', at: first.at, phase: 'end' }] : []
}
