import { DEFAULT_AGE_NORMS, normFor } from '../src/domain/ageNorms.js'
import type { BabyEvent } from '../src/domain/events.js'
import { outlook } from '../src/domain/outlook.js'
import { sleepSessions, summarizeDay } from '../src/domain/summary.js'
import { weeksOld } from '../src/knowledge/index.js'
import type { SharedStore } from './household.js'
import { NO_HOUSEHOLD_REPLY, spokenAmount, spokenClock, spokenDuration, spokenEntry, voiceContext } from './voice.js'
import type { VoiceContext, VoiceRequest } from './voice.model.js'

const DAY_MS = 24 * 60 * 60 * 1000
const MINUTE_MS = 60_000
/** Long enough to find the last feed and a sleep that began yesterday evening. */
const TODAY_LOOKBACK_MS = 2 * DAY_MS
/** The history the outlook learns the baby's rhythm from, as the in-app assistant uses. */
const OUTLOOK_LOOKBACK_MS = 14 * DAY_MS

export const NO_OUTLOOK_REPLY = 'I need a few more days of logs before I can say what comes next.'

/** The household's events and "now" moved onto this process's local clock, which the domain code reads. */
function onLocalClock(ctx: VoiceContext): { events: BabyEvent[]; now: number } {
  return { events: ctx.events.map((e) => ({ ...e, at: e.at + ctx.shift })), now: ctx.nowMs + ctx.shift }
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The last feed, whether the baby sleeps now, and today's totals, as one short spoken answer. */
export async function voiceToday(store: SharedStore, input: VoiceRequest): Promise<string> {
  const ctx = await voiceContext(store, input, TODAY_LOOKBACK_MS)
  if (!ctx) return NO_HOUSEHOLD_REPLY
  const clock = (at: number) => spokenClock(at, ctx.zone)

  const lastFeed = ctx.events.filter((e) => e.kind === 'feed').at(-1)
  const open = sleepSessions(ctx.events).at(-1)
  const local = onLocalClock(ctx)
  const day = summarizeDay(local.events, new Date(local.now), ctx.schedule)
  const ml = day.feedMl > 0 ? `, ${spokenAmount(day.feedMl, ctx.unit)}s in bottles` : ''
  const sleep = day.sleepMinutes > 0 ? `${spokenDuration(day.sleepMinutes)} of sleep` : 'no sleep'

  return [
    lastFeed
      ? `Last feed was ${spokenDuration((ctx.nowMs - lastFeed.at) / MINUTE_MS)} ago, ${spokenEntry(lastFeed, ctx.unit)} at ${clock(lastFeed.at)}.`
      : 'No feed logged in the last 2 days.',
    open && open.end === undefined ? `${ctx.baby} has been asleep since ${clock(open.start)}.` : '',
    day.feeds + day.changes + day.sleepMinutes === 0
      ? 'Nothing else logged today.'
      : `Today so far: ${count(day.feeds, 'feed')}${ml}, ${sleep}, ${count(day.wet, 'wet diaper')} and ${count(day.dirty, 'dirty diaper')}.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/** What comes next (nap, wake, feed, bedtime) as time ranges from the same outlook the app shows. */
export async function voiceNext(store: SharedStore, input: VoiceRequest): Promise<string> {
  const ctx = await voiceContext(store, input, OUTLOOK_LOOKBACK_MS)
  if (!ctx) return NO_HOUSEHOLD_REPLY
  const local = onLocalClock(ctx)
  const weeks = weeksOld(ctx.birth, ctx.nowMs)
  const { items } = outlook(local.events, normFor(DEFAULT_AGE_NORMS, weeks), weeks, local.now, ctx.schedule)
  if (items.length === 0) return NO_OUTLOOK_REPLY
  return items
    .map((item) => {
      const from = spokenClock(item.from - ctx.shift, ctx.zone)
      const to = spokenClock(item.to - ctx.shift, ctx.zone)
      return `${item.title}: ${from === to ? from : `${from} to ${to}`}.`
    })
    .join(' ')
}
