import type { BabyEvent } from '../domain/events'

export interface HandoffBrief {
  headline: string
  lines: string[]
}

const HOUR = 3_600_000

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
}

function lastOf<K extends BabyEvent['kind']>(past: BabyEvent[], kind: K): Of<K> | undefined {
  return past.find((e): e is Of<K> => e.kind === kind)
}

function headlineFor({ past, t }: Shift): string {
  const lastSleep = lastOf(past, 'sleep')
  if (!lastSleep) return 'No sleep logged yet'
  return `${lastSleep.phase === 'start' ? 'Asleep' : 'Awake'} for ${since(t - lastSleep.at)}`
}

function feedLines({ past, recent, t, windowHours }: Shift): string[] {
  const last = lastOf(past, 'feed')
  const lines = [
    last
      ? `Last feed ${since(t - last.at)} ago (${last.amountMl ? `${last.amountMl} ml ` : ''}${last.method})`
      : 'No feed logged yet',
  ]
  const feeds = recent.filter((e): e is Of<'feed'> => e.kind === 'feed')
  const totalMl = feeds.reduce((sum, e) => sum + (e.amountMl ?? 0), 0)
  if (feeds.length) {
    lines.push(`${feeds.length} feed${feeds.length === 1 ? '' : 's'} in the last ${windowHours} h${totalMl ? `, ${totalMl} ml total` : ''}`)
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
    .map((med) => `Gave ${med.name}${med.doseMl ? ` ${med.doseMl} ml` : ''} ${since(t - med.at)} ago`)
}

function tummyLines({ now, past }: Shift): string[] {
  const midnight = new Date(now)
  midnight.setHours(0, 0, 0, 0)
  const tummyMin = past
    .filter((e) => e.at >= midnight.getTime())
    .reduce((sum, e) => sum + (e.kind === 'activity' && e.type === 'tummy' ? (e.durationMin ?? 0) : 0), 0)
  return tummyMin ? [`Tummy time ${tummyMin} min today`] : []
}

function pumpLines({ past, t }: Shift): string[] {
  const last = lastOf(past, 'pump')
  if (!last || t - last.at > 24 * HOUR) return []
  return [`Last pump ${since(t - last.at)} ago${last.amountMl ? ` (${last.amountMl} ml)` : ''}`]
}

function noteLines({ recent }: Shift): string[] {
  return recent.flatMap((e) => (e.note ? [`Note: ${e.note}`] : []))
}

/**
 * Builds the 30-second summary a caregiver reads when taking over.
 * `windowHours` bounds the totals so the brief covers the outgoing shift, not the whole history.
 */
export function buildHandoff(events: BabyEvent[], now: Date, windowHours = 8): HandoffBrief {
  const t = now.getTime()
  const past = events.filter((e) => e.at <= t).sort((a, b) => b.at - a.at)
  const recent = past.filter((e) => t - e.at <= windowHours * HOUR)
  const shift: Shift = { now, t, past, recent, windowHours }
  const sections = [feedLines, diaperLines, medLines, tummyLines, pumpLines, noteLines]
  return { headline: headlineFor(shift), lines: sections.flatMap((section) => section(shift)) }
}

export function handoffText(brief: HandoffBrief): string {
  return [brief.headline, ...brief.lines.map((l) => `- ${l}`)].join('\n')
}
