import type { CardId } from './cardOrder.model'
import type { BabyEvent } from './events'
import type { DaySummary } from './summary'
import type { Schedule } from './schedule'
import type { TrackerDef } from './trackerStore.model'

/** The tile colour: the widget has one colour set per tone (green, grey, blue). */
type WidgetTone = 'feed' | 'diaper' | 'sleep'

/** What tapping a tile does: a log sheet for the three main cards, nothing but opening the app for the rest. */
type WidgetTileAction = 'feed' | 'diaper' | 'sleep' | ''

/** A Dashboard card, or the next nap: part of the Sleep card in the app, still a tile of its own on the widget. */
export type WidgetTileId = CardId | 'nap'

/** One tile on the home-screen widget, made from one selected Dashboard card. */
export interface WidgetTile {
  id: WidgetTileId
  label: string
  tone: WidgetTone
  /** A time the phone draws itself (so a clock reads right after midnight); null when `text` is shown instead. */
  at: number | null
  text: string
  /** A compact count or total appended to the label on a short widget ("6"). Empty for none. */
  short: string
  /** The same figure in words for a tall widget ("6 today"). Empty for none. */
  detail: string
  action: WidgetTileAction
  /** Local midnight ending the day the figures belong to (epoch ms); from then on the phone shows the new day. */
  dayTo?: number
  /** Set on the sleep tile only while asleep, so the phone can keep the total running. */
  live?: WidgetLiveSleep
  /** What the tile shows once `dayTo` has passed, so the phone starts the new day without guessing. */
  reset?: WidgetDayReset
}

/** A day-scoped tile's figures for a day with nothing logged yet. */
export type WidgetDayReset = Pick<WidgetTile, 'text' | 'short' | 'detail'>

/** An open sleep the phone adds to the total at draw time: baseMin + minutes(now - max(since, dayFrom)). */
export interface WidgetLiveSleep {
  /** When the open sleep began (epoch ms). */
  since: number
  /** Today's sleep minutes without the open sleep. */
  baseMin: number
  /** Local midnight starting the day of the figures (epoch ms). */
  dayFrom: number
}

/** The latest times the snapshot already worked out, so tiles do not search the log again. */
export interface WidgetLastTimes {
  feedAt: number | undefined
  diaperAt: number | undefined
  sleepAt: number | undefined
  asleep: boolean
}

/** What the widget needs beyond the log: the selected cards, their names, and the data the tracker and activity tiles read. */
export interface WidgetOptions {
  cards: readonly WidgetTileId[]
  labels: Readonly<Partial<Record<WidgetTileId, string>>>
  schedule: Schedule
  trackers: readonly TrackerDef[]
  tummyGoalMin: number
}

/** Everything one tile builder reads, worked out once per snapshot. */
export interface WidgetTileContext {
  events: readonly BabyEvent[]
  now: number
  options: WidgetOptions
  last: WidgetLastTimes
  day: DaySummary
  /** Local midnight starting today (epoch ms). */
  dayFrom: number
  /** Local midnight ending today (epoch ms). */
  dayTo: number
  label: (id: WidgetTile['id']) => string
}

export type WidgetBuilder = (c: WidgetTileContext) => WidgetTile
