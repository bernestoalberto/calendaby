import { describe, expect, it } from 'vitest'
import { parseCardOrder } from '../domain/cardOrder'
import { TABLE_CARD_ORDER, TABLE_CARDS, withCard } from '../domain/todayCards.test-util'
import type { BabyEvent } from '../domain/events'
import { DEFAULT_SCHEDULE, type Schedule } from '../domain/schedule'
import type { TodayProps } from './today.model'
import { checkupNote, lastDiaperText, lastFeedText, lastMedText, lastSleepText, napBadge, napView, sleepBadge, tonightFor, visibleCards } from './todayRules'

const EVENING = new Date(2026, 10, 20, 18, 40).getTime()
const AFTERNOON = new Date(2026, 10, 20, 15, 0).getTime()
const ago = (min: number) => EVENING - min * 60_000
const event = (e: object) => ({ id: 'x', loggedBy: 'Dad', at: ago(50), ...e }) as BabyEvent

describe('lastFeedText', () => {
  const value = (e: object) => lastFeedText(event({ kind: 'feed', ...e }), 'ml').value

  it('shows the amount, then the minutes, then the way of feeding', () => {
    expect(value({ method: 'bottle', milk: 'formula', amountMl: 90, durationMin: 10 })).toBe('90 ml')
    expect(value({ method: 'breast', durationMin: 12 })).toBe('12m')
    expect(value({ method: 'breast' })).toBe('Nursing')
    expect(value({ method: 'solids' })).toBe('Solids')
  })

  it('keeps only the first part of the detail', () => {
    const { detail } = lastFeedText(event({ kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 90 }), 'ml')
    expect(detail).toContain(' • ')
    expect(detail).not.toContain(' · ')
  })

  it('says when nothing is logged', () => {
    expect(lastFeedText(undefined, 'ml')).toEqual({ value: '—', detail: 'No feed logged' })
  })
})

describe('lastDiaperText', () => {
  it('adds the note after the time when there is one', () => {
    expect(lastDiaperText(event({ kind: 'diaper', contents: 'wet', note: 'rash' }), 'ml').detail).toMatch(/ • rash$/)
    expect(lastDiaperText(event({ kind: 'diaper', contents: 'wet' }), 'ml').detail).not.toContain('•')
    expect(lastDiaperText(undefined, 'ml')).toEqual({ value: '—', detail: 'No change logged' })
  })
})

describe('lastSleepText and sleepBadge', () => {
  const done = { start: ago(200), end: ago(110) }

  it('counts the running sleep before the finished one', () => {
    const running = lastSleepText(true, { start: ago(30) }, done, EVENING)
    expect(running.value).toBe('30m')
    expect(running.detail).toMatch(/^Since /)
    expect(sleepBadge(true, done, EVENING)).toEqual({ tone: 'sage', text: 'Sleeping' })
  })

  it('shows the last finished sleep and how long the baby has been awake', () => {
    const last = lastSleepText(false, undefined, done, EVENING)
    expect(last.value).toBe('1h 30m')
    expect(last.detail).toContain(' – ')
    expect(sleepBadge(false, done, EVENING)).toEqual({ tone: 'lilac', text: 'Awake 1h 50m' })
  })

  it('says when no sleep is logged', () => {
    expect(lastSleepText(false, undefined, { start: ago(5) }, EVENING)).toEqual({ value: '—', detail: 'No sleep logged' })
    expect(sleepBadge(false, undefined, EVENING)).toBeUndefined()
  })
})

describe('lastMedText', () => {
  it('capitalizes the medicine name', () => {
    expect(lastMedText(event({ kind: 'med', name: 'vitamin d' }), 'ml').value).toBe('Vitamin D')
    expect(lastMedText(undefined, 'ml')).toEqual({ value: '—', detail: 'No medicine logged' })
  })
})

describe('napView', () => {
  const at = (patch: Partial<Parameters<typeof napView>[0]>) => napView({ now: EVENING, ...patch })

  it('is still learning without a full estimate', () => {
    expect(at({})).toEqual({ kind: 'learning' })
    expect(at({ forecast: { wakeWindowMin: 120 } })).toEqual({ kind: 'learning' })
    expect(at({ forecast: { wakeWindowMin: 120, nextNapAt: EVENING } })).toEqual({ kind: 'learning' })
  })

  it('says there is no estimate when the set window was dropped', () => {
    expect(at({ napDropped: true })).toEqual({ kind: 'held' })
    expect(at({ napDropped: false })).toEqual({ kind: 'learning' })
  })

  it('asks to check the logs more than an hour past the estimate', () => {
    expect(at({ forecast: { wakeWindowMin: 60, awakeSince: ago(300), nextNapAt: ago(61) } }).kind).toBe('overdue')
    expect(at({ forecast: { wakeWindowMin: 60, awakeSince: ago(300), nextNapAt: ago(60) } }).kind).toBe('predicted')
  })

  it('counts the minutes left to the predicted nap', () => {
    expect(at({ forecast: { wakeWindowMin: 120, awakeSince: ago(60), nextNapAt: ago(-60) } })).toEqual({
      kind: 'predicted',
      left: 60,
      nextNapAt: ago(-60),
      sleepKind: undefined,
    })
  })

  it('forwards the bedtime kind from the forecast', () => {
    expect(
      at({ forecast: { wakeWindowMin: 180, awakeSince: ago(60), nextNapAt: ago(-120), basis: 'set', kind: 'bedtime' } }),
    ).toMatchObject({ kind: 'predicted', sleepKind: 'bedtime' })
  })
})

describe('napBadge', () => {
  it('changes with the minutes left', () => {
    expect(napBadge(-1)).toEqual({ tone: 'oat', text: 'Due now' })
    expect(napBadge(0)).toEqual({ tone: 'lilac', text: 'Soon' })
    expect(napBadge(15)).toEqual({ tone: 'lilac', text: 'Soon' })
    expect(napBadge(16)).toEqual({ tone: 'lilac', text: 'On track' })
  })
})

describe('tonightFor and visibleCards', () => {
  const tonight = { nights: 3, nightFeeds: 1, longestStretchMin: 240 }
  const props = (patch: Partial<TodayProps>) =>
    ({
      on: () => true,
      now: AFTERNOON,
      schedule: DEFAULT_SCHEDULE,
      order: parseCardOrder(undefined, TABLE_CARD_ORDER), cards: [...TABLE_CARDS],
      outlook: { items: [] },
      insights: [],
      sleepIssues: [],
      ...patch,
    }) as TodayProps

  it('shows the evening line from 3 hours before night start', () => {
    expect(tonightFor({ now: AFTERNOON, outlook: { items: [], tonight }, schedule: DEFAULT_SCHEDULE })).toBeUndefined()
    expect(tonightFor({ now: EVENING, outlook: { items: [], tonight }, schedule: DEFAULT_SCHEDULE })).toBe(tonight)
    const lateNight: Schedule = { ...DEFAULT_SCHEDULE, nightStartMin: 21 * 60 }
    expect(tonightFor({ now: new Date(2026, 10, 20, 17, 59).getTime(), outlook: { items: [], tonight }, schedule: lateNight })).toBeUndefined()
    expect(tonightFor({ now: new Date(2026, 10, 20, 18, 0).getTime(), outlook: { items: [], tonight }, schedule: lateNight })).toBe(tonight)
    const earlyNight: Schedule = { ...DEFAULT_SCHEDULE, nightStartMin: 17 * 60 }
    expect(tonightFor({ now: AFTERNOON, outlook: { items: [], tonight }, schedule: earlyNight })).toBe(tonight)
    const clamped: Schedule = { ...DEFAULT_SCHEDULE, dayStartMin: 60, nightStartMin: 120 }
    expect(tonightFor({ now: new Date(2026, 10, 20, 0, 0).getTime(), outlook: { items: [], tonight }, schedule: clamped })).toBe(tonight)
  })

  it('shows the scheduled card only when it has rows', () => {
    expect(visibleCards(props({})).has('scheduled')).toBe(false)
    expect(visibleCards(props({ scheduledRows: [] })).has('scheduled')).toBe(false)
    const row = { key: 'vit:default:2026-06-10-0800', trackerId: 'vit', label: 'Vitamin D 08:00', at: 1, clock: '08:00', status: 'due', kind: 'due', needsSheet: false } as const
    expect(visibleCards(props({ scheduledRows: [row] })).has('scheduled')).toBe(true)
  })
  it('leaves out cards with nothing to show', () => {
    expect([...visibleCards(props({}))]).toEqual(['sayIt', 'feed', 'diaper', 'sleep', 'med', 'nap', 'trackers', 'growth', 'vaccines', 'totals', 'handoff'])
  })

  it('hides the nap card while the baby sleeps and keeps the order of the rest', () => {
    const asleep = props({ asleep: true, current: { start: ago(30) } })
    expect([...visibleCards(asleep)]).toEqual(['sayIt', 'feed', 'diaper', 'sleep', 'med', 'trackers', 'growth', 'vaccines', 'totals', 'handoff'])
    expect(visibleCards(props({ asleep: false })).has('nap')).toBe(true)
  })

  it('keeps the four cards that log even when every feature is off', () => {
    expect([...visibleCards(props({ on: () => false }))]).toEqual(['feed', 'diaper', 'sleep', 'med'])
  })

  it('shows the four Last cards with every feature off because their rows need no feature', () => {
    const shown = visibleCards(props({ on: () => false }))
    for (const id of ['feed', 'diaper', 'sleep', 'med'] as const) expect(shown.has(id)).toBe(true)
  })

  it('hides a disabled row but keeps it in the order', () => {
    const p = props({ cards: withCard('feed', { enabled: false }) })
    expect(visibleCards(p).has('feed')).toBe(false)
    expect(p.order).toContain('feed')
  })

  it('shows a card when any one of its features is on, and hides it when none is', () => {
    const only = (feature: string) => props({ on: (f) => f === feature })
    expect(visibleCards(only('milestones')).has('growth')).toBe(true)
    expect(visibleCards(only('growth')).has('growth')).toBe(true)
    expect(visibleCards(only('vaccines')).has('growth')).toBe(false)
  })

  it('takes the feature gate from the row, not from code', () => {
    expect(visibleCards(props({ on: () => false, cards: withCard('totals', { features: [] }) })).has('totals')).toBe(true)
    expect(visibleCards(props({ on: (f) => f !== 'extra', cards: withCard('feed', { features: ['extra'] }) })).has('feed')).toBe(false)
  })

  it('hides a card whose row is missing', () => {
    expect(visibleCards(props({ cards: TABLE_CARDS.filter((c) => c.id !== 'handoff') })).has('handoff')).toBe(false)
  })

  it('adds a card once it has something to say', () => {
    const shown = visibleCards(
      props({
        logGap: { kind: 'gap', since: ago(600), hours: 6, dueAt: ago(240) },
        sleepIssues: [{ key: 'k', message: 'm' }] as TodayProps['sleepIssues'],
        insights: [{ id: 'i' }] as TodayProps['insights'],
        checkup: { around: EVENING } as TodayProps['checkup'],
      }),
    )
    expect(['logGap', 'sleepIssues', 'insights', 'comingUp'].filter((id) => !(shown as ReadonlySet<string>).has(id))).toEqual([])
  })
})

describe('checkupNote', () => {
  it('lists the vaccines or says none are due', () => {
    expect(checkupNote(['DTaP', 'Hib'])).toBe('Vaccines: DTaP, Hib')
    expect(checkupNote([])).toBe('Well-baby visit, no vaccines due')
  })
})
