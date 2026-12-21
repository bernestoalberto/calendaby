import { MEASURE } from '../domain/trackerSync.model.js'
import type { DiaperContents, FeedMethod, FeedSide } from './capture.model.js'
import { DraftEventSchema, type DraftEvent } from '../domain/events.js'
import type { TrackerDef } from '../domain/trackerStore.model.js'

export interface CaptureResult {
  drafts: DraftEvent[]
  /** Clauses the agent could not turn into an event; the UI asks the parent about these. */
  unsure: string[]
}

/**
 * Turns one free-form line ("fed 120 ml at 3, she's down now") into structured events.
 * The rule-based agent works offline; an LLM-backed agent can implement the same interface later.
 */
export interface CaptureAgent {
  capture(text: string, now: Date, trackers?: readonly TrackerDef[]): Promise<CaptureResult>
}

// Unit words, shared by the capture patterns and the decimal comma pattern so they cannot drift.
const ML = 'ml'
const OZ = 'oz|ounces?'
const KG_WORDS = 'kg|kilos?|kilograms?'
const LB_WORDS = 'lbs?|pounds?'
const CM_INCH = String.raw`cm|centimet\w+|inch|inches`
const MEASURE_UNIT = String.raw`(?:${ML}|${OZ}|${KG_WORDS}|${LB_WORDS}|${CM_INCH})\b`
// (?:^|\D) starts a match only at the head of a digit run; retrying from inside the run is quadratic. It is consumed, so
// read capture groups only, never match[0] or index. Not a lookbehind: iOS before 16.4 cannot parse one.
const RUN_START = String.raw`(?:^|\D)`
/** A run of digits and separators, with whether "at" leads it (a time) and whether a measure unit follows. */
export const DECIMAL_COMMA_RUN = new RegExp(String.raw`(\bat\s+)?([\d.,:]+)(?=(\s*${MEASURE_UNIT})?)`, 'gi')
// The whole run must be one comma decimal, so "1,000" and "3,5,90" keep their commas.
const DECIMAL_COMMA = /^(,?)(\d+),(\d{1,2})$/

const OZ_TO_ML = 29.5735
const MINUTE = 60_000
const SIDE_WORDS = /\b(left|right|both)\b/
const FEED_WORDS = /\b(fed|feed|feeding|bottle|nursed|nursing|breastfed|breast|ate|eat|solids|puree)\b/
const BREAST_WORDS = /\b(nursed|nursing|breastfed|breast)\b/
const SOLID_WORDS = /\b(ate|eat|solids|puree)\b/
const WAKE_WORDS = /\b(woke|awake|wakes|up from)\b/
const ASLEEP_WORDS = /\b(asleep|down|nap|napping|sleeping|fell asleep|bedtime|in bed)\b/
const DIAPER_WORDS = /\b(diaper|nappy|pee|peed|poop|pooped|poo|wet|dirty)\b/
const WET_WORDS = /\b(wet|pee|peed)\b/
const DIRTY_WORDS = /\b(dirty|poop|pooped|poo)\b/
const MED_NAMES = /\b(tylenol|acetaminophen|paracetamol|ibuprofen|motrin|advil|vitamin d|gripe water|simethicone)\b/
export const DOSE_ML = new RegExp(String.raw`${RUN_START}(\d+(?:\.\d+)?)\s*${ML}\b`)
const NOW_WORDS = /\b(just now|right now|now)\b/
export const AGO = /(?:^|\D)(\d+)\s*(m|min|mins|minutes|h|hr|hrs|hours?)\s+ago\b/
const CLOCK = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/
export const DURATION = /(?:^|\D)(\d+)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b(?!\s+ago)/
export const AMOUNT = new RegExp(String.raw`${RUN_START}(\d+(?:\.\d+)?)\s*(${ML}|${OZ})\b`)

export function parseLog(text: string, now: Date, trackers?: readonly TrackerDef[]): CaptureResult {
  const drafts: DraftEvent[] = []
  const unsure: string[] = []
  // A time stated once ("at 3 fed 120ml and changed a wet diaper") carries to the clauses after it.
  let carriedAt: number | undefined

  for (const clause of splitClauses(text)) {
    const at = resolveTime(clause, now) ?? carriedAt ?? now.getTime()
    carriedAt = at
    const found = parseClause(clause, at, trackers)
    if (found.length === 0) unsure.push(clause)
    drafts.push(...found)
  }
  return { drafts: mergeMeasures(drafts), unsure }
}

/** "6,2 kg" is 6.2 kg, not a clause break. A run after "at" or without a unit is left alone. */
function dotDecimals(text: string): string {
  return text.replace(DECIMAL_COMMA_RUN, (match: string, at: string | undefined, run: string, unit: string | undefined) =>
    at || !unit ? match : run.replace(DECIMAL_COMMA, '$1$2.$3'),
  )
}

function splitClauses(text: string): string[] {
  return dotDecimals(text)
    .split(/[,;\n]|\.(?!\d)|\bthen\b/i)
    .map((c) => c.trim())
    .filter((c) => c.length > 0)
}

function parseClause(clause: string, at: number, trackers?: readonly TrackerDef[]): DraftEvent[] {
  const c = clause.toLowerCase()
  const pump = parsePump(c, at)
  // A pumping clause is not a feed, even when it says "breast".
  const feed = pump ? undefined : parseFeed(c, at)
  const builtIn = [pump, parseMeasure(c, at), parseActivity(c, at), feed, parseSleep(c, at), parseDiaper(c, at), parseMed(c, at)].filter(
    (d): d is DraftEvent => d !== undefined,
  )
  if (builtIn.length > 0 || !trackers) return builtIn
  const custom = parseCustomTracker(c, at, trackers)
  return custom ? [custom] : []
}

function parseSide(c: string): FeedSide | undefined {
  return SIDE_WORDS.exec(c)?.[1] as FeedSide | undefined
}

function feedMethod(c: string): FeedMethod {
  if (BREAST_WORDS.test(c)) return 'breast'
  return SOLID_WORDS.test(c) ? 'solids' : 'bottle'
}

function parseFeed(c: string, at: number): DraftEvent | undefined {
  if (!FEED_WORDS.test(c)) return undefined
  const method = feedMethod(c)
  return { kind: 'feed', at, method, amountMl: parseAmountMl(c), side: method === 'breast' ? parseSide(c) : undefined }
}

function parseSleep(c: string, at: number): DraftEvent | undefined {
  if (WAKE_WORDS.test(c)) return { kind: 'sleep', at, phase: 'end' }
  return ASLEEP_WORDS.test(c) ? { kind: 'sleep', at, phase: 'start' } : undefined
}

function diaperContents(c: string): DiaperContents {
  if (!DIRTY_WORDS.test(c)) return 'wet'
  return WET_WORDS.test(c) ? 'both' : 'dirty'
}

function parseDiaper(c: string, at: number): DraftEvent | undefined {
  return DIAPER_WORDS.test(c) ? { kind: 'diaper', at, contents: diaperContents(c) } : undefined
}

function parseMed(c: string, at: number): DraftEvent | undefined {
  const med = MED_NAMES.exec(c)
  if (!med) return undefined
  const dose = DOSE_ML.exec(c)
  return { kind: 'med', at, name: med[1], doseMl: dose ? Number(dose[1]) : undefined }
}

const LB_G = 453.592
const IN_MM = 25.4
const NUM = String.raw`(\d+(?:[.,]\d+)?)`
// HEAD_SIZE goes without RUN_START: it is anchored by "head", and its whole match is removed from the clause.

/**
 * "weighed 6.2 kg", "8 lb 11 oz", "62 cm long", "head 41 cm". A unit is required: a bare number is never guessed to be a
 * weight or a size. A bare "62 cm" is a length and a bare "6 kg" a weight, so "weighed 6.2 kg, 62 cm, head 41 cm" is one entry.
 * "in" alone is not a unit ("fed 4 in a row"); inches must say inch.
 */
const SIZE_UNIT = String.raw`(${CM_INCH})\b`
const HEAD_SIZE = new RegExp(String.raw`head(?:\s+circumference)?\D{0,12}?${NUM}\s*${SIZE_UNIT}`)
export const SIZE = new RegExp(String.raw`${RUN_START}${NUM}\s*${SIZE_UNIT}`)
export const KG = new RegExp(String.raw`${RUN_START}${NUM}\s*(?:${KG_WORDS})\b`)
export const LB = new RegExp(String.raw`${RUN_START}${NUM}\s*(?:${LB_WORDS})\b(?:\s*(?:and\s*)?${NUM}\s*(?:${OZ})\b)?`)

const decimal = (v: string | undefined) => Number((v ?? '0').replace(',', '.'))

function parseWeightG(c: string): number | undefined {
  const kg = KG.exec(c)
  if (kg) return Math.round(decimal(kg[1]) * 1000)
  const lb = LB.exec(c)
  return lb ? Math.round(decimal(lb[1]) * LB_G + decimal(lb[2]) * (LB_G / 16)) : undefined
}

function parseMeasure(c: string, at: number): DraftEvent | undefined {
  const head = HEAD_SIZE.exec(c)
  const headMm = head ? sizeMm(head[1], head[2]) : undefined
  const rest = head ? c.replace(head[0], ' ') : c
  const size = SIZE.exec(rest)
  const weightG = parseWeightG(rest)
  const lengthMm = size ? sizeMm(size[1], size[2]) : undefined
  if (weightG === undefined && lengthMm === undefined && headMm === undefined) return undefined
  const draft = DraftEventSchema.safeParse({ kind: 'measure', at, weightG, lengthMm, headMm })
  return draft.success ? draft.data : undefined
}

function sizeMm(value: string, unit: string): number {
  const n = Number(value.replace(',', '.'))
  return Math.round(unit.startsWith('c') ? n * 10 : n * IN_MM)
}

/** Measurements said in separate clauses at one time are one entry. */
function mergeMeasures(drafts: DraftEvent[]): DraftEvent[] {
  const out: DraftEvent[] = []
  for (const d of drafts) {
    const into = d.kind === 'measure' ? out.find((o) => o.kind === 'measure' && o.at === d.at) : undefined
    if (into?.kind === 'measure' && d.kind === 'measure') {
      into.weightG ??= d.weightG
      into.lengthMm ??= d.lengthMm
      into.headMm ??= d.headMm
    } else out.push(d)
  }
  return out
}

// Ids match the seeded `activity_types` rows; a custom type added in the app is logged by tapping it.
const ACTIVITY_WORDS: [string, RegExp][] = [
  ['tummy', /\btummy\b/],
  ['crawl', /\b(crawl|crawled|crawling)\b/],
  ['swim', /\b(swim|swam|swimming|pool)\b/],
  ['walk', /\b(walked|walking|took steps)\b/],
  ['bath', /\b(bath|bathed|bathing)\b/],
  ['outdoor', /\b(outside|outdoors?|walk|park)\b/],
  ['indoor', /\b(played|play time|playtime|playing)\b/],
]

function parsePump(c: string, at: number): DraftEvent | undefined {
  if (!/\b(pump|pumped|pumping)\b/.test(c)) return undefined
  return { kind: 'pump', at, amountMl: parseAmountMl(c), side: parseSide(c), durationMin: parseDurationMin(c) }
}

function parseActivity(c: string, at: number): DraftEvent | undefined {
  const found = ACTIVITY_WORDS.find(([, words]) => words.test(c))
  return found && { kind: 'activity', at, type: found[0], durationMin: parseDurationMin(c) }
}

const REGEX_META = /[.*+?^${}()|[\]\\]/g
const BARE_NUMBER = /(?:^|\D)(\d+(?:[.,]\d+)?)(?!\s*(?:am|pm|:|\d))/

function buildTrackDraft(t: TrackerDef, c: string, at: number): DraftEvent | undefined {
  if (t.measure === MEASURE.minutes) {
    return { kind: 'activity', at, type: t.id, durationMin: parseDurationMin(c) }
  }
  const unit = t.unit || undefined
  if (t.measure === MEASURE.done) {
    return { kind: 'track', at, trackerId: t.id, label: t.label, measure: 'done', value: 1, unit }
  }
  const withoutTime = c.replace(AGO, ' ').replace(CLOCK, ' ')
  const numMatch = BARE_NUMBER.exec(withoutTime)
  const parsed = numMatch ? Number(numMatch[1].replace(',', '.')) : undefined
  if (t.measure === MEASURE.count) {
    const val = parsed !== undefined && Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 1
    return { kind: 'track', at, trackerId: t.id, label: t.label, measure: 'count', value: val, unit }
  }
  if (parsed === undefined || !Number.isFinite(parsed) || parsed < 0) return undefined
  return { kind: 'track', at, trackerId: t.id, label: t.label, measure: 'number', value: parsed, unit }
}

function parseCustomTracker(c: string, at: number, trackers: readonly TrackerDef[]): DraftEvent | undefined {
  const match = trackers
    .filter((t) => t.state === 'active')
    .find((t) => {
      const escaped = t.label.trim().toLowerCase().replace(REGEX_META, String.raw`\$&`)
      return escaped.length > 0 && new RegExp(String.raw`\b${escaped}\b`).test(c)
    })
  return match ? buildTrackDraft(match, c, at) : undefined
}

/** "5 min", "1 hour"; a time like "5 min ago" is not a duration. */
function parseDurationMin(c: string): number | undefined {
  const m = DURATION.exec(c)
  if (!m) return undefined
  return m[2].startsWith('h') ? Number(m[1]) * 60 : Number(m[1])
}

function parseAmountMl(c: string): number | undefined {
  const m = AMOUNT.exec(c)
  if (!m) return undefined
  const n = Number(m[1])
  return m[2] === 'ml' ? n : Math.round(n * OZ_TO_ML)
}

function agoTime(c: string, nowMs: number): number | undefined {
  const ago = AGO.exec(c)
  if (!ago) return undefined
  const n = Number(ago[1])
  return nowMs - (ago[2].startsWith('h') ? n * 60 : n) * MINUTE
}

/** The 24-hour values a spoken hour can mean. */
function clockHours(hour: number, meridiem: string | undefined): number[] {
  if (meridiem) return [(hour % 12) + (meridiem === 'pm' ? 12 : 0)]
  return hour > 12 ? [hour] : [hour % 12, (hour % 12) + 12]
}

/** Parents log the past: the most recent matching time today or yesterday that is not in the future. */
function latestPast(hours: number[], minute: number, now: Date): number | undefined {
  const candidates = hours.flatMap((h) =>
    [0, -1].map((dayOffset) => {
      const d = new Date(now)
      d.setDate(d.getDate() + dayOffset)
      d.setHours(h, minute, 0, 0)
      return d.getTime()
    }),
  )
  const past = candidates.filter((t) => t <= now.getTime() + MINUTE)
  return past.length ? Math.max(...past) : undefined
}

function clockTime(c: string, now: Date): number | undefined {
  const clock = CLOCK.exec(c)
  if (!clock) return undefined
  const hour = Number(clock[1])
  const minute = Number(clock[2] ?? 0)
  if (hour > 23 || minute > 59) return undefined
  return latestPast(clockHours(hour, clock[3]), minute, now)
}

/** Returns epoch ms for "now", "20 min ago", "at 3", "at 3:30pm"; undefined when the clause has no time. */
export function resolveTime(clause: string, now: Date): number | undefined {
  const c = clause.toLowerCase()
  if (NOW_WORDS.test(c)) return now.getTime()
  return agoTime(c, now.getTime()) ?? clockTime(c, now)
}
