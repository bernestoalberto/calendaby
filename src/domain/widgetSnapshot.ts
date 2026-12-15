import { z } from 'zod'
import type { BabyEvent } from './events.js'
import { sleepSessions } from './summary.js'
import { buildWidgetTiles } from './widgetTiles.js'
import type { WidgetOptions, WidgetTile } from './widgetTiles.model.js'

const WidgetActionSchema = z.enum(['feed', 'diaper', 'sleep'])
export type WidgetAction = z.infer<typeof WidgetActionSchema>

export interface WidgetSnapshot {
  feed: string
  diaper: string
  sleep: string
  feedAt: number | null
  diaperAt: number | null
  sleepAt: number | null
  asleep: boolean
  updatedAt: number
  /** One tile per selected Dashboard card; empty when the caller gave no card options. */
  tiles: WidgetTile[]
}

export function parseWidgetAction(raw: unknown): WidgetAction | undefined {
  const parsed = WidgetActionSchema.safeParse(raw)
  return parsed.success ? parsed.data : undefined
}

function sameLocalDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

/** Clock time for today; weekday + clock time for any other local day so yesterday's time does not read as today. */
export function formatWidgetTime(at: number | undefined, now: number): string {
  if (at === undefined) return '—'
  const d = new Date(at)
  const clock = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  if (sameLocalDay(d, new Date(now))) return clock
  return `${d.toLocaleDateString([], { weekday: 'short' })} ${clock}`
}

function latestAt(events: readonly BabyEvent[], kind: 'feed' | 'diaper'): number | undefined {
  let latest: number | undefined
  for (const e of events) {
    if (e.kind === kind && (latest === undefined || e.at > latest)) latest = e.at
  }
  return latest
}

export function buildWidgetSnapshot(events: readonly BabyEvent[], now: number, options?: WidgetOptions): WidgetSnapshot {
  const feedAt = latestAt(events, 'feed')
  const diaperAt = latestAt(events, 'diaper')
  const sessions = sleepSessions([...events])
  const current = sessions.at(-1)
  const asleep = current !== undefined && current.end === undefined
  const lastDone = [...sessions].reverse().find((s) => s.end !== undefined)
  const sleepAt = asleep ? current.start : lastDone?.end

  return {
    feed: formatWidgetTime(feedAt, now),
    diaper: formatWidgetTime(diaperAt, now),
    sleep: formatWidgetTime(sleepAt, now),
    feedAt: feedAt ?? null,
    diaperAt: diaperAt ?? null,
    sleepAt: sleepAt ?? null,
    asleep,
    updatedAt: now,
    tiles: options ? buildWidgetTiles(events, now, options, { feedAt, diaperAt, sleepAt, asleep }) : [],
  }
}
