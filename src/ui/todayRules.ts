import type { CardId } from '../domain/cardOrder'
import type { BabyEvent } from '../domain/events'
import { minuteOfDay } from '../domain/schedule'
import { clock, eventDetail } from './kinds'
import { duration, formatAmount, type Unit } from './time'
import type { BadgeText, CardAction, LastText, NapCardProps, NapView, SleepSource, TodayProps } from './today.model'

const NOTHING = '—'

function feedValue(feed: BabyEvent, unit: Unit): string {
  if (feed.kind !== 'feed') return NOTHING
  if (feed.amountMl) return formatAmount(feed.amountMl, unit)
  if (feed.durationMin) return `${feed.durationMin}m`
  return feed.method === 'breast' ? 'Nursing' : 'Solids'
}

export function lastFeedText(feed: BabyEvent | undefined, unit: Unit): LastText {
  if (!feed) return { value: NOTHING, detail: 'No feed logged' }
  return { value: feedValue(feed, unit), detail: `${clock(feed.at)} • ${eventDetail(feed, unit).split(' · ')[0]}` }
}

export function lastDiaperText(diaper: BabyEvent | undefined, unit: Unit): LastText {
  if (!diaper) return { value: NOTHING, detail: 'No change logged' }
  const note = diaper.note ? ` • ${diaper.note}` : ''
  return { value: eventDetail(diaper, unit), detail: `${clock(diaper.at)}${note}` }
}

export function lastSleepText(asleep: boolean, current: TodayProps['current'], lastDone: TodayProps['lastDone'], now: number): LastText {
  if (asleep && current) return { value: duration(now - current.start), detail: `Since ${clock(current.start)}` }
  if (lastDone?.end === undefined) return { value: NOTHING, detail: 'No sleep logged' }
  return { value: duration(lastDone.end - lastDone.start), detail: `${clock(lastDone.start)} – ${clock(lastDone.end)}` }
}

export function sleepBadge(asleep: boolean, lastDone: TodayProps['lastDone'], now: number): BadgeText | undefined {
  if (asleep) return { tone: 'sage', text: 'Sleeping' }
  if (lastDone?.end === undefined) return undefined
  return { tone: 'lilac', text: `Awake ${duration(now - lastDone.end)}` }
}

export function lastMedText(med: BabyEvent | undefined, unit: Unit): LastText {
  if (!med) return { value: NOTHING, detail: 'No medicine logged' }
  const value = med.kind === 'med' ? med.name.replace(/\b\w/g, (c) => c.toUpperCase()) : NOTHING
  return { value, detail: `${clock(med.at)} • ${eventDetail(med, unit)}` }
}

/** Sleep or Wake, whichever comes next; it opens the sheet that asks when. */
export function sleepAction(asleep: boolean, onToggleSleep: () => void, card: SleepSource): CardAction {
  const label = asleep ? 'Wake' : 'Sleep'
  return { label, name: `${label}, from ${card}`, onClick: onToggleSleep }
}

export function napView(p: Pick<NapCardProps, 'asleep' | 'current' | 'forecast' | 'napDropped' | 'now'>): NapView {
  const f = p.forecast
  if (p.asleep && p.current) return { kind: 'sleeping', since: p.current.start, wakeWindowMin: f?.wakeWindowMin }
  if (p.napDropped) return { kind: 'held' }
  if (f?.nextNapAt === undefined || f.awakeSince === undefined) return { kind: 'learning' }
  const { nextNapAt, awakeSince, wakeWindowMin } = f
  const left = Math.round((nextNapAt - p.now) / 60_000)
  // Long past the estimate usually means a sleep was not logged, not a baby awake for hours.
  if (left < -60) return { kind: 'overdue', awakeSince, wakeWindowMin }
  const progress = Math.min(1, Math.max(0, (p.now - awakeSince) / (wakeWindowMin * 60_000)))
  return { kind: 'predicted', left, progress, nextNapAt, awakeSince, wakeWindowMin, basis: f.basis, sleepKind: f.kind }
}

export function napBadge(left: number): BadgeText {
  if (left < 0) return { tone: 'oat', text: 'Due now' }
  return { tone: 'lilac', text: left <= 15 ? 'Soon' : 'On track' }
}

/** The evening line is shown from 3 hours before night start. */
export function tonightFor(p: Pick<TodayProps, 'now' | 'outlook' | 'schedule'>) {
  return minuteOfDay(p.now) >= Math.max(0, p.schedule.nightStartMin - 180) ? p.outlook.tonight : undefined
}

function hasComingUp(p: Pick<TodayProps, 'now' | 'outlook' | 'checkup' | 'schedule'>) {
  return p.outlook.items.length > 0 || Boolean(tonightFor(p)) || Boolean(p.checkup)
}

const SHOWN: Record<CardId, (p: TodayProps) => boolean> = {
  sayIt: (p) => p.on('freeText'),
  logGap: (p) => Boolean(p.logGap),
  addWidget: (p) => Boolean(p.widgetPrompt),
  // Always there: these cards are the way to log.
  feed: () => true,
  diaper: () => true,
  sleep: () => true,
  med: () => true,
  nap: (p) => p.on('napForecast'),
  insights: (p) => p.on('aiInsights') && p.insights.length > 0,
  sleepIssues: (p) => p.sleepIssues.length > 0,
  growth: (p) => p.on('growth') || p.on('milestones'),
  vaccines: (p) => p.on('vaccines'),
  totals: (p) => p.on('totals'),
  comingUp: (p) => p.on('insights') && hasComingUp(p),
  handoff: (p) => p.on('handoff'),
}

/** The cards that have something to show, in the parent's order. */
export function visibleCards(p: TodayProps): Set<CardId> {
  return new Set(p.order.filter((id) => SHOWN[id](p)))
}

export function checkupNote(vaccines: readonly string[]): string {
  return vaccines.length > 0 ? `Vaccines: ${vaccines.join(', ')}` : 'Well-baby visit, no vaccines due'
}

export const shortDate = (ms: number): string => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })
