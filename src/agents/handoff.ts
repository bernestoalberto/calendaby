import type { BabyEvent } from '../domain/events'
import { countDayStart, DEFAULT_SCHEDULE, type Schedule } from '../domain/schedule'
import { isVisitNote } from '../domain/visitNotes'

export interface HandoffBrief {
  headline: string
  lines: string[]
}

const HOUR = 3_600_000
/** A visit note shows only its title here; the text stays private. */
const VISIT_NOTE_LABEL = 'Visit note'
const VISIT_FALLBACK_TITLE = 'doctor visit'

function since(ms: number): string {
  const mins = Math.max(0, Math.round(ms / 60_000))
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

type Of<K extends BabyEvent['kind']> = Extract<BabyEvent, { kind: K }>

/** Everything a line builder needs: events up to now, newest first, and those inside the shift window. */
interface Shift {
  now: Date
  t: number
  past: BabyEvent[]
  recent: BabyEvent[]
  windowHours: number
  /** When today's counted day began. */
  dayFrom: number
}

function lastOf<K extends BabyEvent['kind']>(past: BabyEvent[], kind: K): Of<K> | undefined {
  return past.find((e): e is Of<K> => e.kind === kind)
}

function headlineFor({ past, t }: Shift): string {
  const lastSleep = lastOf(past, 'sleep')
  if (!lastSleep) return 'No sleep logged yet'
  return `${lastSleep.phase === 'start' ? 'Asleep' : 'Awake'} for ${since(t - lastSleep.at)}`
}

function feedSummary(last: Of<'feed'>, t: number): string {
  const amount = last.amountMl ? `${last.amountMl} ml ` : ''
  return `Last feed ${since(t - last.at)} ago (${amount}${last.method})`
}

function feedLines({ past, recent, t, windowHours }: Shift): string[] {
  const last = lastOf(past, 'feed')
  const lines = [last ? feedSummary(last, t) : 'No feed logged yet']
  const feeds = recent.filter((e): e is Of<'feed'> => e.kind === 'feed')
  const totalMl = feeds.reduce((sum, e) => sum + (e.amountMl ?? 0), 0)
  if (feeds.length) {
    const plural = feeds.length === 1 ? '' : 's'
    const mlNote = totalMl ? `, ${totalMl} ml total` : ''
    lines.push(`${feeds.length} feed${plural} in the last ${windowHours} h${mlNote}`)
  }
  return lines
}

function diaperLines({ past, t }: Shift): string[] {
  const last = lastOf(past, 'diaper')
  return last ? [`Last diaper ${since(t - last.at)} ago (${last.contents})`] : []
}

function medLines({ past, t }: Shift): string[] {
  return past
    .filter((e): e is Of<'med'> => e.kind === 'med' && t - e.at <= 24 * HOUR)
    .map((med) => {
      const dose = med.doseMl ? ` ${med.doseMl} ml` : ''
      return `Gave ${med.name}${dose} ${since(t - med.at)} ago`
    })
}

function tummyLines({ dayFrom, past }: Shift): string[] {
  const tummyMin = past
    .filter((e) => e.at >= dayFrom)
    .reduce((sum, e) => sum + (e.kind === 'activity' && e.type === 'tummy' ? (e.durationMin ?? 0) : 0), 0)
  return tummyMin ? [`Tummy time ${tummyMin} min today`] : []
}

function pumpLines({ past, t }: Shift): string[] {
  const last = lastOf(past, 'pump')
  if (!last || t - last.at > 24 * HOUR) return []
  const amount = last.amountMl ? ` (${last.amountMl} ml)` : ''
  return [`Last pump ${since(t - last.at)} ago${amount}`]
}

function formatTrackLine(e: Of<'track'>, countTotal: number): string {
  if (e.measure === 'done') return `${e.label} done today`
  const unit = e.unit ? ` ${e.unit}` : ''
  if (e.measure === 'count') return `${e.label}: ${countTotal}${unit} today`
  return `${e.label}: ${e.value}${unit}`
}

function todayCountTotals(past: BabyEvent[], midnight: number): Map<string, number> {
  const totals = new Map<string, number>()
  for (const e of past) {
    if (e.kind === 'track' && e.measure === 'count' && e.at >= midnight) {
      totals.set(e.trackerId, (totals.get(e.trackerId) ?? 0) + e.value)
    }
  }
  return totals
}

function trackLines({ dayFrom: midnight, past, t }: Shift): string[] {
  const countTotals = todayCountTotals(past, midnight)
  const seen = new Set<string>()
  const lines: string[] = []
  for (const e of past) {
    if (e.kind !== 'track' || seen.has(e.trackerId)) continue
    const cutoff = e.measure === 'number' ? t - 24 * HOUR : midnight
    if (e.at < cutoff) continue
    seen.add(e.trackerId)
    lines.push(formatTrackLine(e, countTotals.get(e.trackerId) ?? e.value))
  }
  return lines
}

function noteLines({ recent }: Shift): string[] {
  return recent.flatMap((e) => {
    if (isVisitNote(e)) return [`${VISIT_NOTE_LABEL}: ${e.visit.title ?? VISIT_FALLBACK_TITLE}`]
    return e.note ? [`Note: ${e.note}`] : []
  })
}

/**
 * Builds the 30-second summary a caregiver reads when taking over.
 * `windowHours` bounds the totals so the brief covers the outgoing shift, not the whole history.
 */
export function buildHandoff(events: BabyEvent[], now: Date, windowHours = 8, schedule: Schedule = DEFAULT_SCHEDULE): HandoffBrief {
  const t = now.getTime()
  const past = events.filter((e) => e.at <= t).sort((a, b) => b.at - a.at)
  const recent = past.filter((e) => t - e.at <= windowHours * HOUR)
  const shift: Shift = { now, t, past, recent, windowHours, dayFrom: countDayStart(t, schedule) }
  const sections = [feedLines, diaperLines, medLines, tummyLines, trackLines, pumpLines, noteLines]
  return { headline: headlineFor(shift), lines: sections.flatMap((section) => section(shift)) }
}

export function handoffText(brief: HandoffBrief): string {
  return [brief.headline, ...brief.lines.map((l) => `- ${l}`)].join('\n')
}
