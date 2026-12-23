import { CHECKUPS } from '../knowledge/checkups.js'
import type { CheckupSchedule } from '../knowledge/checkups.model.js'
import { weeksOld } from '../knowledge/index.js'
import type { RedFlag } from '../knowledge/red-flags.model.js'
import { SOURCES, type Source } from '../knowledge/sources.js'
import { isBabyVisit, type Appointment } from './appointments.js'
import type { BabyEvent } from './events.js'
import { feedForecast } from './predictions.js'
import { DEFAULT_TIMING_CONFIG } from './timingConfig.js'
import type { TimingConfig } from './timingConfig.model.js'
import { formatMinutes } from './summary.js'
import { matchListed } from './vaccineRecord.js'
import { DEFAULT_VACCINE_TYPES } from './vaccines.js'

interface PrepLine {
  text: string
  source: Source
}

export interface VisitPrep {
  /** Cited facts about the visit, from the curated pediatric knowledge. Empty when it is not a checkup. */
  expect: PrepLine[]
  /** Practical steps built from the baby's own log. */
  plan: string[]
}

const CHECKUP_PATTERNS: readonly RegExp[] = [
  /check-?up|pediatric|vaccin|immuni[sz]|\bshots?\b/i,
  /well[- ]?(?:baby|child|visit)/i,
  /\b\d+[- ]?(?:week|month|year)s?\b/i,
]

const isCheckupTitle = (title: string): boolean => CHECKUP_PATTERNS.some((p) => p.test(title))
// A scheduled visit within this many weeks of the baby's age on the day is that visit.
const SAME_VISIT_WEEKS = 3

function clockText(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function nearestVisit(ageWeeks: number, schedule: CheckupSchedule) {
  const [first, ...rest] = schedule.visits
  if (!first) return undefined
  const nearest = rest.reduce((best, v) => (Math.abs(v.at - ageWeeks) < Math.abs(best.at - ageWeeks) ? v : best), first)
  return Math.abs(nearest.at - ageWeeks) > SAME_VISIT_WEEKS ? undefined : nearest
}

/** The vaccines this visit lists that are already in the vaccination record. The doctor decides what is due. */
function recordedLine(events: BabyEvent[], visit: { vaccines: string[] }): string | undefined {
  const found = new Map<string, number>()
  for (const text of visit.vaccines) for (const m of matchListed(text, DEFAULT_VACCINE_TYPES, events)) if (m.doses > 0) found.set(m.label, m.doses)
  if (found.size === 0) return undefined
  const names = [...found].map(([label, doses]) => `${label} (${doses} ${doses === 1 ? 'dose' : 'doses'})`).join(', ')
  return `Already in your vaccination record and named for this visit: ${names}. The doctor decides what is due.`
}

function expectations(ageWeeks: number, redFlags: readonly RedFlag[], schedule: CheckupSchedule): PrepLine[] {
  const nearest = nearestVisit(ageWeeks, schedule)
  if (!nearest) return []

  const lines: PrepLine[] = [
    { text: `This looks like the ${nearest.label} checkup. The doctor usually checks growth, feeding, sleep and development.`, source: SOURCES.medlineWellChild },
  ]
  if (nearest.vaccines.length > 0) {
    lines.push({ text: `Vaccines usually offered: ${nearest.vaccines.join('; ')}. ${schedule.note}`, source: SOURCES.cdcVaccines })
    const fever = redFlags.find((f) => f.id.startsWith('fever') && ageWeeks >= f.from && ageWeeks < f.to)
    if (fever) lines.push({ text: `If there is a fever after the visit: ${fever.say}`, source: SOURCES[fever.source] })
  }
  return lines
}

/**
 * What to expect at an appointment and how to fit it around the baby's day. Facts come from the cited knowledge in
 * `src/knowledge/`, never from a model's memory; the plan comes from the baby's own log. A caregiver's or unknown visit
 * gets only the time to leave.
 */
export function visitPrep(
  a: Appointment,
  baby: string,
  birth: string | undefined,
  events: BabyEvent[],
  now: number,
  redFlags: readonly RedFlag[],
  timing: Pick<TimingConfig, 'visitLeaveLeadMin'> = DEFAULT_TIMING_CONFIG,
  schedule: CheckupSchedule = CHECKUPS.us,
): VisitPrep {
  const start = a.startsAt
  if (start === undefined) return { expect: [], plan: [] }

  const plan = [`Leave by ${clockText(start - timing.visitLeaveLeadMin * 60_000)}.`]
  if (!isBabyVisit(a)) return { expect: [], plan }
  const feed = feedForecast(events, now)
  if (feed) {
    plan.push(`${baby} usually feeds about every ${formatMinutes(feed.intervalMin)}. Plan a feed 30 to 45 minutes before the visit.`)
  }
  plan.push('Pack diapers, a change of clothes and something for a feed.')

  if (!isCheckupTitle(a.title)) return { expect: [], plan }

  const age = weeksOld(birth, start)
  if (age === undefined) {
    plan.push('Add the birth date in Profile to see what is usually covered at this visit.')
    return { expect: [], plan }
  }
  const line = recordedLine(events, nearestVisit(age, schedule) ?? { vaccines: [] })
  if (line) plan.push(line)
  return { expect: expectations(age, redFlags, schedule), plan }
}
