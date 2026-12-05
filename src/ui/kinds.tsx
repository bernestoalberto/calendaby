import { activityLabel, DEFAULT_ACTIVITY_TYPES, type ActivityType } from '../domain/activities'
import type { BabyEvent } from '../domain/events'
import { bodyUnits, formatMeasure, MEASURES, measureValue } from '../domain/growth'
import { formatAmount, type Unit } from './time'

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase())

const STATE_TEXT = { yes: 'Does this now', not_yet: 'Not yet', unsure: 'Not sure' } as const

function measureParts(e: Extract<BabyEvent, { kind: 'measure' }>, unit: Unit): string[] {
  return MEASURES.flatMap((m) => {
    const value = measureValue(e, m.id)
    return value === undefined ? [] : [`${m.label} ${formatMeasure(m.id, value, bodyUnits(unit))}`]
  })
}

type Kind = BabyEvent['kind']
type Of<K extends Kind> = Extract<BabyEvent, { kind: K }>
/** One rule per event kind, so adding a kind is a compile error until every table covers it. */
type Rules<Args extends unknown[]> = { [K in Kind]: (e: Of<K>, ...args: Args) => string }

/** The table's rule for this event's kind. The cast is safe because the key is the event's own kind. */
function rule<Args extends unknown[]>(table: Rules<Args>, e: BabyEvent): (e: BabyEvent, ...args: Args) => string {
  return table[e.kind] as (e: BabyEvent, ...args: Args) => string
}

const withMinutes = (min?: number) => (min ? ` · ${min}m` : '')
const withAmount = (ml: number | undefined, unit: Unit) => (ml ? ` · ${formatAmount(ml, unit)}` : '')

function feedTitle(e: Of<'feed'>, unit: Unit): string {
  if (e.method === 'solids') return 'Solids'
  if (e.method !== 'breast') return `Bottle${withAmount(e.amountMl, unit)}`
  if (e.durationMin) return `Nursing${withMinutes(e.durationMin)}`
  return `Nursing${e.side ? `, ${e.side}` : ''}`
}

function trackTitle(e: Of<'track'>, types: ActivityType[]): string {
  const name = types.find((t) => t.id === e.trackerId)?.label ?? e.label
  if (e.measure === 'done') return `${name} · Done`
  return `${name} · ${e.value}${e.unit ? ` ${e.unit}` : ''}`
}

const TITLES: Rules<[Unit, ActivityType[]]> = {
  feed: feedTitle,
  sleep: (e) => (e.phase === 'start' ? 'Fell asleep' : 'Woke up'),
  diaper: (e) => (e.contents === 'both' ? 'Diaper · wet + dirty' : `Diaper · ${e.contents}`),
  med: (e) => `${titleCase(e.name)}${e.doseMl ? ` · ${e.doseMl} ml` : ''}`,
  note: (e) => e.note,
  activity: (e, _unit, types) => `${activityLabel(types, e.type)}${withMinutes(e.durationMin)}`,
  pump: (e, unit) => `Pumped${withAmount(e.amountMl, unit)}`,
  measure: (e, unit) => `Growth · ${measureParts(e, unit).join(', ')}`,
  milestone: (e) => e.text,
  vaccine: (e) => `${e.label}${e.dose ? ` · dose ${e.dose}` : ''}`,
  track: (e, _unit, types) => trackTitle(e, types),
}

export function eventTitle(e: BabyEvent, unit: Unit = 'ml', types: ActivityType[] = DEFAULT_ACTIVITY_TYPES): string {
  return rule(TITLES, e)(e, unit, types)
}

const FEED_HEADINGS = { breast: 'Nursing Feed', solids: 'Solids', bottle: 'Bottle Feed' } as const

const HEADINGS: Rules<[ActivityType[]]> = {
  feed: (e) => FEED_HEADINGS[e.method === 'breast' || e.method === 'solids' ? e.method : 'bottle'],
  sleep: (e) => (e.phase === 'start' ? 'Fell Asleep' : 'Woke Up'),
  diaper: () => 'Diaper Change',
  med: (e) => titleCase(e.name),
  note: () => 'Note',
  activity: (e, types) => activityLabel(types, e.type),
  pump: () => 'Pumping',
  measure: () => 'Growth',
  milestone: () => 'Milestone',
  vaccine: () => 'Vaccine',
  track: (e, types) => types.find((t) => t.id === e.trackerId)?.label ?? e.label,
}

export function eventHeading(e: BabyEvent, types: ActivityType[] = DEFAULT_ACTIVITY_TYPES): string {
  return rule(HEADINGS, e)(e, types)
}

const MILK_NAMES = { formula: 'Formula', breastmilk: 'Breast milk' } as const

function feedDetail(e: Of<'feed'>, unit: Unit): string {
  if (e.method === 'solids') return 'Solids'
  if (e.method === 'breast') {
    if (e.durationMin) return `Total duration: ${e.durationMin} mins`
    return e.side ? `${titleCase(e.side)} side` : 'Nursing'
  }
  const milk = e.milk === 'formula' || e.milk === 'breastmilk' ? MILK_NAMES[e.milk] : 'Bottle'
  return e.amountMl ? `${milk} · ${formatAmount(e.amountMl, unit)}` : milk
}

function pumpDetail(e: Of<'pump'>, unit: Unit): string {
  const parts = [e.amountMl ? formatAmount(e.amountMl, unit) : '', e.side ? `${titleCase(e.side)} side` : '', e.durationMin ? `${e.durationMin} mins` : '']
  return parts.filter(Boolean).join(' · ') || 'Logged'
}

const DETAILS: Rules<[Unit]> = {
  feed: feedDetail,
  sleep: () => '',
  diaper: (e) => (e.contents === 'both' ? 'Wet & Dirty' : titleCase(e.contents)),
  med: (e) => (e.doseMl ? `${e.doseMl} ml` : 'Given'),
  note: () => '',
  activity: (e) => (e.durationMin ? `${e.durationMin} mins` : 'Logged'),
  pump: pumpDetail,
  measure: (e, unit) => measureParts(e, unit).join(' · '),
  milestone: (e) => STATE_TEXT[e.state],
  vaccine: (e) => [e.place, e.lot ? `Lot ${e.lot}` : ''].filter(Boolean).join(' · ') || 'Given',
  track: (e) => (e.measure === 'done' ? 'Done' : `${e.value}${e.unit ? ` ${e.unit}` : ''}`),
}

export function eventDetail(e: BabyEvent, unit: Unit): string {
  return rule(DETAILS, e)(e, unit)
}

export function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}
