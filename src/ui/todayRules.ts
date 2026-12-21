import type { CardId } from '../domain/cardOrder'
import type { BabyEvent } from '../domain/events'
import type { TodayCardRow } from '../domain/todayCards.model'
import { minuteOfDay } from '../domain/schedule'
import { needsAttention } from '../state/trackerScheduleCard'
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

export function lastActivityText(
  activity: BabyEvent | undefined,
  types: readonly { id: string; label: string }[] | undefined,
): LastText {
  if (activity?.kind !== 'activity') return { value: NOTHING, detail: 'No activity logged' }
  const label = types?.find((t) => t.id === activity.type)?.label ?? activity.type
  const value = label.replace(/\b\w/g, (c) => c.toUpperCase())
  const mins = activity.durationMin ? ` • ${activity.durationMin}m` : ''
  return { value, detail: `${clock(activity.at)}${mins}` }
}

export function lastPumpText(pump: BabyEvent | undefined, unit: Unit): LastText {
  if (pump?.kind !== 'pump') return { value: NOTHING, detail: 'No pumping logged' }
  return { value: pump.amountMl ? formatAmount(pump.amountMl, unit) : 'Pumped', detail: `${clock(pump.at)} • ${eventDetail(pump, unit)}` }
}

/** Sleep or Wake, whichever comes next; it opens the sheet that asks when. */
export function sleepAction(asleep: boolean, onToggleSleep: () => void, card: SleepSource): CardAction {
  const label = asleep ? 'Wake' : 'Sleep'
  return { label, name: `${label}, from ${card}`, onClick: onToggleSleep }
}

/** The nap card is only drawn while the baby is awake, so there is no sleeping view. */
export function napView(p: Pick<NapCardProps, 'forecast' | 'napDropped' | 'now'>): NapView {
  const f = p.forecast
  if (p.napDropped) return { kind: 'held' }
  if (f?.nextNapAt === undefined || f.awakeSince === undefined) return { kind: 'learning' }
  const { nextNapAt, awakeSince, wakeWindowMin } = f
  const left = Math.round((nextNapAt - p.now) / 60_000)
  // Long past the estimate usually means a sleep was not logged, not a baby awake for hours.
  if (left < -60) return { kind: 'overdue', awakeSince, wakeWindowMin }
  return { kind: 'predicted', left, nextNapAt, sleepKind: f.kind }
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

const ALWAYS = () => true

/** The rules that need the baby's data. Which feature switches a card needs comes from its today_card row. */
const HAS_CONTENT: Record<CardId, (p: TodayProps) => boolean> = {
  sayIt: ALWAYS,
  logGap: (p) => Boolean(p.logGap),
  solidsTip: (p) => Boolean(p.solidsTip),
  // Only an upcoming row is nothing due: the card stays hidden.
  course: (p) => (p.courses ?? []).length > 0,
  scheduled: (p) => (p.scheduledRows ?? []).some(needsAttention),
  addWidget: (p) => Boolean(p.widgetPrompt),
  feed: ALWAYS,
  diaper: ALWAYS,
  sleep: ALWAYS,
  med: ALWAYS,
  activity: ALWAYS,
  // Shown once something was pumped; the row's `pumping` feature switch hides it for everyone else.
  pump: (p) => p.lastPump !== undefined,
  // The Last Sleep card already shows a running sleep and its Wake button.
  nap: (p) => !(p.asleep && p.current),
  trackers: ALWAYS,
  insights: (p) => p.insights.length > 0,
  sleepIssues: (p) => p.sleepIssues.length > 0,
  growth: ALWAYS,
  vaccines: ALWAYS,
  totals: ALWAYS,
  comingUp: hasComingUp,
  handoff: ALWAYS,
}

/** A row with no features always passes; otherwise any one of its features being on is enough. */
function featureGate(row: TodayCardRow, on: TodayProps['on']): boolean {
  return row.features.length === 0 || row.features.some((f) => on(f))
}

/** The cards that have something to show, in the parent's order: the row is enabled, its features allow it, and it has content. */
export function visibleCards(p: TodayProps): Set<CardId> {
  const rows = new Map(p.cards.map((c) => [c.id, c]))
  return new Set(
    p.order.filter((id) => {
      const row = rows.get(id)
      return row !== undefined && row.enabled && featureGate(row, p.on) && HAS_CONTENT[id](p)
    }),
  )
}

export function checkupNote(vaccines: readonly string[]): string {
  return vaccines.length > 0 ? `Vaccines: ${vaccines.join(', ')}` : 'Well-baby visit, no vaccines due'
}

export const shortDate = (ms: number): string => new Date(ms).toLocaleDateString([], { month: 'short', day: 'numeric' })
