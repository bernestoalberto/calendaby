import type { CardId } from './cardOrder'
import type { BabyEvent } from './events'
import type { DaySummary } from './summary'
import type { Schedule } from './schedule'
import type { TrackerDef } from './trackerStore.model'

/** The tile colour: the widget has one colour set per tone (green, grey, blue). */
type WidgetTone = 'feed' | 'diaper' | 'sleep'

/** What tapping a tile does: a log sheet for the three main cards, nothing but opening the app for the rest. */
type WidgetTileAction = 'feed' | 'diaper' | 'sleep' | ''

/** One tile on the home-screen widget, made from one selected Dashboard card. */
export interface WidgetTile {
  id: CardId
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
  cards: readonly CardId[]
  labels: Readonly<Partial<Record<CardId, string>>>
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
  label: (id: WidgetTile['id']) => string
}

export type WidgetBuilder = (c: WidgetTileContext) => WidgetTile
