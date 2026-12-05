import { CHECKUPS, nextCheckups } from './checkups.js'
import type { CheckupSchedule, Region } from './checkups.model.js'
import { GAPS, GUIDES, TOPICS, type GapTopic } from './guidance.js'
import type { Guide } from './guidance.model.js'
import { DOSING_REPLY } from './red-flags.js'
import type { RedFlag } from './red-flags.model.js'
import { SOURCES, type Source, type SourceId } from './sources.js'

export { screen } from './red-flags.js'
export { nextCheckups } from './checkups.js'

export const TOPIC_NAMES = [...TOPICS, 'checkups', 'red-flags', 'medicine', 'wake-windows', 'leaps'] as const
type Topic = (typeof TOPIC_NAMES)[number]

type Fact = { text: string; cite: number }
type Answer = { topic: Topic; ageWeeks?: number; facts: Fact[]; sources: Source[]; note?: string }

/** Whole weeks since a YYYY-MM-DD birth date; undefined when missing or in the future. */
export function weeksOld(birth: string | undefined, now: number): number | undefined {
  if (!birth) return undefined
  const ms = now - new Date(`${birth}T00:00`).getTime()
  return Number.isNaN(ms) || ms < 0 ? undefined : Math.floor(ms / (7 * 86_400_000))
}

const inBand = (age: number | undefined, from: number, to: number) =>
  age === undefined || (age >= from && age < to)

type Raw = { text: string; source: SourceId }
type Picked = { raw: Raw[]; note?: string }

function checkupFacts(ageWeeks: number | undefined, region: Region, schedule: CheckupSchedule): Picked {
  const visits = ageWeeks === undefined ? schedule.visits : nextCheckups(ageWeeks, region, 3, schedule)
  const raw = visits.map((v) => {
    const shots = v.vaccines.length ? ` Vaccines usually offered: ${v.vaccines.join('; ')}.` : ''
    return { text: `${v.label} checkup.${shots}`, source: v.vaccines.length ? 'cdcVaccines' : 'medlineWellChild' } satisfies Raw
  })
  return { raw, note: schedule.note }
}

function pickFacts(
  topic: Topic,
  ageWeeks: number | undefined,
  region: Region,
  redFlags: readonly RedFlag[],
  guides: readonly Guide[],
  schedule: CheckupSchedule,
): Picked {
  if (topic === 'wake-windows' || topic === 'leaps') return { raw: [], note: GAPS[topic satisfies GapTopic] }
  if (topic === 'medicine') return { raw: [{ text: DOSING_REPLY, source: 'medlineFever' }] }
  if (topic === 'checkups') return checkupFacts(ageWeeks, region, schedule)
  if (topic === 'red-flags') {
    return { raw: redFlags.filter((f) => inBand(ageWeeks, f.from, f.to)).map((f) => ({ text: f.say, source: f.source })) }
  }
  return { raw: guides.filter((g) => g.topic === topic && inBand(ageWeeks, g.from, g.to)) }
}

/** Curated guidance for a topic, filtered to the baby's age when known, with numbered citations. */
export function guide(
  topic: Topic,
  ageWeeks?: number,
  region: Region = 'us',
  redFlags: readonly RedFlag[] = [],
  guides: readonly Guide[] = GUIDES,
  schedule: CheckupSchedule = CHECKUPS[region],
): Answer {
  const { raw, note: found } = pickFacts(topic, ageWeeks, region, redFlags, guides, schedule)
  const note = !raw.length && !found ? 'No vetted guidance for this topic at this age. Suggest asking the pediatrician.' : found

  const ids: SourceId[] = []
  const facts = raw.map(({ text, source }) => {
    if (!ids.includes(source)) ids.push(source)
    return { text, cite: ids.indexOf(source) + 1 }
  })
  return { topic, ageWeeks, facts, sources: ids.map((id) => SOURCES[id]), note }
}

/** Rules for the chat agent; appended to its system prompt. */
export const GUIDE_RULES = `
Pediatric guidance rules:
1. For baby-care questions call pediatric_guide and answer only from what it returns. Name the source in the reply, e.g. "(CDC)", and include its link once.
2. If the guide returns no facts or a note that says there is no vetted guidance, say so plainly and suggest the pediatrician. Never fill gaps from memory.
3. Never diagnose. Never give medicine doses; dosing depends on weight and the product, so point to the pediatrician or a pharmacist.
4. If the parent describes a red flag, open the reply with what to do (call 911, or call the pediatrician now) before anything else.
5. Growth percentiles come only from getGrowth and are WHO standards, not a diagnosis. Never say a baby is underweight, overweight or failing to grow. If a reading is under the 3rd or over the 97th percentile, or the percentile has moved a lot between readings, say it is worth raising with the pediatrician and that one reading rarely tells the whole story. If getGrowth says percentiles are unavailable, say what Profile needs (sex and birth date) instead of estimating.
6. Ranges are typical, not targets. If the baby's log is outside a range but the baby seems well, say that varies and suggest raising it at the next checkup.
`
