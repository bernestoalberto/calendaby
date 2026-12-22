import { napOutlook } from './analytics'
import type { CardId } from './cardOrder.model'
import { MAX_DASHBOARD_CARDS } from './dashboardCards'
import { countDayStart } from './schedule'
import type { BabyEvent } from './events'
import { formatMinutes, summarizeDay } from './summary'
import type { TrackerDef } from './trackerStore.model'
import { trackerTodayText } from './trackerSummary'
import type {
  WidgetBuilder as Builder,
  WidgetDayReset,
  WidgetLastTimes,
  WidgetLiveSleep,
  WidgetOptions,
  WidgetTile,
  WidgetTileContext as Context,
  WidgetTileId,
} from './widgetTiles.model'

/** Most trackers named on the one Trackers tile; the rest are counted. */
const TRACKERS_SHOWN = 2
const NO_TIME = null
const NEXT_DAY = 1
const NO_VALUE = '—'
const NO_TRACKERS = 'None pinned'
const TRACKER_JOIN = ' · '
const NOTHING_LOGGED: readonly BabyEvent[] = []

const count = (n: number): Pick<WidgetTile, 'short' | 'detail'> => ({ short: String(n), detail: `${n} today` })
const none: Pick<WidgetTile, 'short' | 'detail'> = { short: '', detail: '' }
const countReset: WidgetDayReset = { text: NO_VALUE, ...count(0) }
const sleepTotal = (mins: number): Pick<WidgetTile, 'short' | 'detail'> => {
  const total = formatMinutes(mins)
  return { short: total, detail: `${total} today` }
}

function medsToday(c: Context): number {
  return c.events.filter((e) => e.kind === 'med' && e.at >= c.dayFrom && e.at <= c.now).length
}

/** The open sleep for the phone to keep counting: today's total without it, plus when it began. */
function liveSleep(c: Context): WidgetLiveSleep | undefined {
  const since = c.last.sleepAt
  if (!c.last.asleep || since === undefined) return undefined
  const before = c.events.filter((e) => e.at < since)
  const baseMin = summarizeDay(before, new Date(c.now), c.options.schedule).sleepMinutes
  return { since, baseMin, dayFrom: c.dayFrom }
}

function sleepTile(c: Context): WidgetTile {
  const live = liveSleep(c)
  return {
    id: 'sleep',
    label: c.last.asleep ? 'Sleeping' : c.label('sleep'),
    tone: 'sleep',
    at: c.last.sleepAt ?? NO_TIME,
    text: NO_VALUE,
    ...sleepTotal(c.day.sleepMinutes),
    action: 'sleep',
    dayTo: c.dayTo,
    reset: { text: NO_VALUE, ...sleepTotal(0) },
    ...(live ? { live } : {}),
  }
}

function napTile(c: Context): WidgetTile {
  const at = c.last.asleep ? undefined : napOutlook([...c.events], c.now, c.options.schedule).forecast?.nextNapAt
  return { id: 'nap', label: c.label('nap'), tone: 'sleep', at: at ?? NO_TIME, text: NO_VALUE, ...none, action: '' }
}

function activityTile(c: Context): WidgetTile {
  const goal = c.options.tummyGoalMin
  const detail = goal > 0 ? `of ${goal} min` : ''
  return {
    id: 'activity',
    label: c.label('activity'),
    tone: 'feed',
    at: NO_TIME,
    text: formatMinutes(c.day.tummyMinutes),
    short: '',
    detail,
    action: '',
    dayTo: c.dayTo,
    reset: { text: formatMinutes(0), short: '', detail },
  }
}

function trackersText(shown: readonly TrackerDef[], events: readonly BabyEvent[], now: number): string {
  return shown.length > 0 ? shown.map((t) => `${t.label} ${trackerTodayText(t, events, now)}`).join(TRACKER_JOIN) : NO_TRACKERS
}

function trackersTile(c: Context): WidgetTile {
  const pinned = c.options.trackers.filter((t) => t.state === 'active' && t.pinned)
  const shown = pinned.slice(0, TRACKERS_SHOWN)
  const more = pinned.length - shown.length
  const detail = more > 0 ? `+${more} more` : ''
  return {
    id: 'trackers',
    label: c.label('trackers'),
    tone: 'diaper',
    at: NO_TIME,
    text: trackersText(shown, c.events, c.now),
    short: '',
    detail,
    action: '',
    dayTo: c.dayTo,
    reset: { text: trackersText(shown, NOTHING_LOGGED, c.dayTo), short: '', detail },
  }
}

/** The same time of day, one day on, so a count-from time other than midnight carries over. */
function nextDayStart(dayFrom: number): number {
  const d = new Date(dayFrom)
  d.setDate(d.getDate() + NEXT_DAY)
  return d.getTime()
}

const BUILDERS: Partial<Record<WidgetTile['id'], Builder>> = {
  feed: (c) => ({ id: 'feed', label: c.label('feed'), tone: 'feed', at: c.last.feedAt ?? NO_TIME, text: NO_VALUE, ...count(c.day.feeds), action: 'feed', dayTo: c.dayTo, reset: countReset }),
  diaper: (c) => ({ id: 'diaper', label: c.label('diaper'), tone: 'diaper', at: c.last.diaperAt ?? NO_TIME, text: NO_VALUE, ...count(c.day.changes), action: 'diaper', dayTo: c.dayTo, reset: countReset }),
  sleep: sleepTile,
  nap: napTile,
  med: (c) => ({ id: 'med', label: c.label('med'), tone: 'diaper', at: NO_TIME, text: NO_VALUE, ...count(medsToday(c)), action: '', dayTo: c.dayTo, reset: countReset }),
  activity: activityTile,
  trackers: trackersTile,
}

/** The widget's tiles for the selected Dashboard cards: Sleep brings its next nap along while there is room for a tile. */
export function widgetCards(selected: readonly CardId[], napOn: boolean): WidgetTileId[] {
  return napOn && selected.includes('sleep') && selected.length < MAX_DASHBOARD_CARDS ? [...selected, 'nap'] : [...selected]
}

/** One tile per selected Dashboard card, in the dashboard's order; a card the widget has no tile for is skipped. */
export function buildWidgetTiles(events: readonly BabyEvent[], now: number, options: WidgetOptions, last: WidgetLastTimes): WidgetTile[] {
  const dayFrom = countDayStart(now, options.schedule)
  const context: Context = {
    events,
    now,
    options,
    last,
    day: summarizeDay([...events], new Date(now), options.schedule),
    dayFrom,
    dayTo: nextDayStart(dayFrom),
    label: (id) => options.labels[id] ?? id,
  }
  return options.cards.flatMap((id) => {
    const tile = BUILDERS[id]?.(context)
    return tile ? [tile] : []
  })
}
