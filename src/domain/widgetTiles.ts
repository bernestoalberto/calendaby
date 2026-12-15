import { napOutlook } from './analytics'
import type { BabyEvent } from './events'
import { formatMinutes, summarizeDay } from './summary'
import { trackerTodayText } from './trackerSummary'
import type { WidgetBuilder as Builder, WidgetLastTimes, WidgetOptions, WidgetTile, WidgetTileContext as Context } from './widgetTiles.model'

/** Most trackers named on the one Trackers tile; the rest are counted. */
const TRACKERS_SHOWN = 2
const NO_TIME = null

const count = (n: number): Pick<WidgetTile, 'short' | 'detail'> => ({ short: String(n), detail: `${n} today` })
const none: Pick<WidgetTile, 'short' | 'detail'> = { short: '', detail: '' }

function medsToday(c: Context): number {
  const from = new Date(c.now).setHours(0, 0, 0, 0)
  return c.events.filter((e) => e.kind === 'med' && e.at >= from && e.at <= c.now).length
}

function napTile(c: Context): WidgetTile {
  const at = c.last.asleep ? undefined : napOutlook([...c.events], c.now, c.options.schedule).forecast?.nextNapAt
  return { id: 'nap', label: c.label('nap'), tone: 'sleep', at: at ?? NO_TIME, text: '—', ...none, action: '' }
}

function activityTile(c: Context): WidgetTile {
  const goal = c.options.tummyGoalMin
  return {
    id: 'activity',
    label: c.label('activity'),
    tone: 'feed',
    at: NO_TIME,
    text: formatMinutes(c.day.tummyMinutes),
    short: '',
    detail: goal > 0 ? `of ${goal} min` : '',
    action: '',
  }
}

function trackersTile(c: Context): WidgetTile {
  const pinned = c.options.trackers.filter((t) => t.state === 'active' && t.pinned)
  const shown = pinned.slice(0, TRACKERS_SHOWN).map((t) => `${t.label} ${trackerTodayText(t, c.events, c.now)}`)
  const more = pinned.length - shown.length
  return {
    id: 'trackers',
    label: c.label('trackers'),
    tone: 'diaper',
    at: NO_TIME,
    text: shown.length > 0 ? shown.join(' · ') : 'None pinned',
    short: '',
    detail: more > 0 ? `+${more} more` : '',
    action: '',
  }
}

const BUILDERS: Partial<Record<WidgetTile['id'], Builder>> = {
  feed: (c) => ({ id: 'feed', label: c.label('feed'), tone: 'feed', at: c.last.feedAt ?? NO_TIME, text: '—', ...count(c.day.feeds), action: 'feed' }),
  diaper: (c) => ({ id: 'diaper', label: c.label('diaper'), tone: 'diaper', at: c.last.diaperAt ?? NO_TIME, text: '—', ...count(c.day.changes), action: 'diaper' }),
  sleep: (c) => {
    const total = formatMinutes(c.day.sleepMinutes)
    return {
      id: 'sleep',
      label: c.last.asleep ? 'Sleeping' : c.label('sleep'),
      tone: 'sleep',
      at: c.last.sleepAt ?? NO_TIME,
      text: '—',
      short: total,
      detail: `${total} today`,
      action: 'sleep',
    }
  },
  nap: napTile,
  med: (c) => ({ id: 'med', label: c.label('med'), tone: 'diaper', at: NO_TIME, text: '—', ...count(medsToday(c)), action: '' }),
  activity: activityTile,
  trackers: trackersTile,
}

/** One tile per selected Dashboard card, in the dashboard's order; a card the widget has no tile for is skipped. */
export function buildWidgetTiles(events: readonly BabyEvent[], now: number, options: WidgetOptions, last: WidgetLastTimes): WidgetTile[] {
  const context: Context = {
    events,
    now,
    options,
    last,
    day: summarizeDay([...events], new Date(now), options.schedule),
    label: (id) => options.labels[id] ?? id,
  }
  return options.cards.flatMap((id) => {
    const tile = BUILDERS[id]?.(context)
    return tile ? [tile] : []
  })
}
