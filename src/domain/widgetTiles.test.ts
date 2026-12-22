import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import type { TrackerDef } from './trackerStore.model'
import { buildWidgetSnapshot } from './widgetSnapshot'
import { widgetCards } from './widgetTiles'
import type { WidgetOptions } from './widgetTiles.model'

const NOW = new Date(2026, 10, 5, 14, 0).getTime()
const at = (h: number, m = 0) => new Date(2026, 10, 5, h, m).getTime()

const tracker = (over: Partial<TrackerDef>): TrackerDef => ({
  id: 'vitd', label: 'Vitamin D', measure: 'done', unit: '', icon: 'pill', color: 'sage', quick: [], goal: null, alertMin: null,
  alertRepeat: false, alertVibrate: 'pulse', alertHaptic: 'success', alertHapticPattern: '', alertMessage: '',
  state: 'active', pinned: true, sort: 0, schedule: '', ...over,
})

const options = (cards: WidgetOptions['cards'], trackers: TrackerDef[] = []): WidgetOptions => ({
  cards,
  labels: { feed: 'Last Feed', diaper: 'Last Diaper', sleep: 'Last Sleep', nap: 'Next Nap', med: 'Medicine', activity: 'Tummy', trackers: 'Trackers' },
  schedule: { dayStartMin: 420, nightStartMin: 1140, wakeWindows: { values: [], source: 'auto' } as never, napLength: null },
  trackers,
  tummyGoalMin: 30,
})

const events: BabyEvent[] = [
  { id: 'f1', kind: 'feed', method: 'bottle', amountMl: 120, at: at(8), loggedBy: 'Dad' },
  { id: 'f2', kind: 'feed', method: 'bottle', amountMl: 120, at: at(12), loggedBy: 'Dad' },
  { id: 'f0', kind: 'feed', method: 'bottle', amountMl: 120, at: new Date(2026, 10, 4, 20).getTime(), loggedBy: 'Dad' },
  { id: 'd1', kind: 'diaper', contents: 'wet', at: at(9), loggedBy: 'Dad' },
  { id: 'm1', kind: 'med', name: 'Vitamin D', at: at(10), loggedBy: 'Dad' },
]

describe('widget tiles', () => {
  it('makes one tile per selected card, in the dashboard order', () => {
    const tiles = buildWidgetSnapshot(events, NOW, options(['diaper', 'feed', 'med'])).tiles
    expect(tiles.map((t) => t.id)).toEqual(['diaper', 'feed', 'med'])
  })

  it('adds the next nap beside Sleep while a tile is free', () => {
    expect(widgetCards(['feed', 'diaper', 'sleep'], true)).toEqual(['feed', 'diaper', 'sleep', 'nap'])
    expect(widgetCards(['feed', 'diaper', 'sleep'], false)).toEqual(['feed', 'diaper', 'sleep'])
    expect(widgetCards(['feed', 'diaper', 'sleep', 'med'], true)).toEqual(['feed', 'diaper', 'sleep', 'med'])
    expect(widgetCards(['feed', 'diaper'], true)).toEqual(['feed', 'diaper'])
  })

  it('counts only today for feed, diaper and medicine, and keeps the log-sheet actions', () => {
    const [feed, diaper, med] = buildWidgetSnapshot(events, NOW, options(['feed', 'diaper', 'med'])).tiles
    expect(feed).toMatchObject({ label: 'Last Feed', at: at(12), short: '2', detail: '2 today', action: 'feed' })
    expect(diaper).toMatchObject({ at: at(9), short: '1', action: 'diaper' })
    expect(med).toMatchObject({ short: '1', detail: '1 today', action: '' })
  })

  it('shows the sleep total and Sleeping while a sleep is open', () => {
    const asleep: BabyEvent[] = [{ id: 's1', kind: 'sleep', phase: 'start', at: at(13), loggedBy: 'Dad' }]
    const [sleep] = buildWidgetSnapshot(asleep, NOW, options(['sleep'])).tiles
    expect(sleep).toMatchObject({ label: 'Sleeping', at: at(13), action: 'sleep' })
    expect(sleep.detail).toMatch(/today$/)
  })

  it('gives the open sleep a live base that leaves the open part out', () => {
    const log: BabyEvent[] = [
      { id: 's0', kind: 'sleep', phase: 'start', at: at(9), loggedBy: 'Dad' },
      { id: 'e0', kind: 'sleep', phase: 'end', at: at(10), loggedBy: 'Dad' },
      { id: 's1', kind: 'sleep', phase: 'start', at: at(13), loggedBy: 'Dad' },
    ]
    const [sleep] = buildWidgetSnapshot(log, NOW, options(['sleep'])).tiles
    expect(sleep.live).toEqual({ since: at(13), baseMin: 60, dayFrom: at(0) })
    expect(sleep.dayTo).toBe(new Date(2026, 10, 6).getTime())
  })

  it('lets only the part after midnight count when the sleep began yesterday', () => {
    const since = new Date(2026, 10, 4, 22).getTime()
    const log: BabyEvent[] = [{ id: 's1', kind: 'sleep', phase: 'start', at: since, loggedBy: 'Dad' }]
    const [sleep] = buildWidgetSnapshot(log, NOW, options(['sleep'])).tiles
    expect(sleep.live).toEqual({ since, baseMin: 0, dayFrom: at(0) })
  })

  it('has no live sleep while awake', () => {
    const [sleep] = buildWidgetSnapshot(events, NOW, options(['sleep'])).tiles
    expect(sleep.live).toBeUndefined()
  })

  it('marks every day-figure tile with the midnight that ends the day', () => {
    const tiles = buildWidgetSnapshot(events, NOW, options(['feed', 'diaper', 'sleep', 'med', 'activity', 'nap', 'trackers'])).tiles
    const dayTo = new Date(2026, 10, 6).getTime()
    const byId = Object.fromEntries(tiles.map((t) => [t.id, t.dayTo]))
    expect(byId).toEqual({ feed: dayTo, diaper: dayTo, sleep: dayTo, med: dayTo, activity: dayTo, nap: undefined, trackers: dayTo })
  })

  it('publishes what every day-scoped tile shows once the day has passed', () => {
    const done: BabyEvent[] = [...events, { id: 'a1', kind: 'activity', type: 'tummy', durationMin: 20, at: at(11), loggedBy: 'Dad' } as BabyEvent]
    const pinned = [tracker({ id: 'a', label: 'Vit D' }), tracker({ id: 'b', label: 'Probiotic' }), tracker({ id: 'c', label: 'Iron' })]
    const tiles = buildWidgetSnapshot(done, NOW, options(['feed', 'diaper', 'sleep', 'med', 'activity', 'nap', 'trackers'], pinned)).tiles
    const byId = Object.fromEntries(tiles.map((t) => [t.id, t.reset]))
    expect(byId).toEqual({
      feed: { text: '—', short: '0', detail: '0 today' },
      diaper: { text: '—', short: '0', detail: '0 today' },
      sleep: { text: '—', short: '0m', detail: '0m today' },
      med: { text: '—', short: '0', detail: '0 today' },
      activity: { text: '0m', short: '', detail: 'of 30 min' },
      nap: undefined,
      trackers: { text: 'Vit D None today · Probiotic None today', short: '', detail: '+1 more' },
    })
  })

  it('names the first pinned trackers and counts the rest', () => {
    const pinned = [tracker({ id: 'a', label: 'Vit D' }), tracker({ id: 'b', label: 'Probiotic' }), tracker({ id: 'c', label: 'Iron' })]
    const [tile] = buildWidgetSnapshot(events, NOW, options(['trackers'], [...pinned, tracker({ id: 'x', pinned: false })])).tiles
    expect(tile.text).toBe('Vit D None today · Probiotic None today')
    expect(tile.detail).toBe('+1 more')
  })

  it('says so when no tracker is pinned', () => {
    const [tile] = buildWidgetSnapshot(events, NOW, options(['trackers'], [tracker({ pinned: false })])).tiles
    expect(tile.text).toBe('None pinned')
  })

  it('shows tummy minutes against the goal', () => {
    const [tile] = buildWidgetSnapshot(events, NOW, options(['activity'])).tiles
    expect(tile).toMatchObject({ id: 'activity', detail: 'of 30 min', action: '' })
  })

  it('gives no tiles without card options', () => {
    expect(buildWidgetSnapshot(events, NOW).tiles).toEqual([])
  })
})
