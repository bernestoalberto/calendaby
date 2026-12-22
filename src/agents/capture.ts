import { MEASURE } from '../domain/trackerSync.model.js'
import type { DiaperContents, FeedMethod, FeedSide } from './capture.model.js'
import { DraftEventSchema, type DraftEvent } from '../domain/events.js'
import { MAX_COURSE_DAYS, MAX_COURSE_DOSES } from '../domain/medCourse.js'
import type { MedCourseInput } from '../domain/medCourse.model.js'
import { TEMPERATURE_TRACKER_ID } from '../domain/temperature.js'
import type { TrackerDef } from '../domain/trackerStore.model.js'

export interface CaptureResult {
  drafts: DraftEvent[]
  /** Set when a sentence started a prescription course; the app starts it and logs the first dose. */
  courses?: MedCourseInput[]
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
// "temp 99,5" and "fever of 38,2 c" carry no unit word a decimal comma could be told by, so the word before it does.
const TEMPERATURE_COMMA = /(\b(?:temp|temperature|fever)\b[a-z ]{0,20}\d{2,3}),(\d)(?!\d)/gi
// The whole run must be one comma decimal, so "1,000" and "3,5,90" keep their commas.
const DECIMAL_COMMA = /^(,?)(\d+),(\d{1,2})$/

const OZ_TO_ML = 29.5735
const MINUTE = 60_000
const SIDE_WORDS = /\b(left|right|both)\b/
const FEED_WORDS = /\b(fed|feed|feeding|bottle|nursed|nursing|breastfed|breast|ate|eat|drank|solids|puree)\b/
const BREAST_WORDS = /\b(nursed|nursing|breastfed|breast)\b/
const SOLID_WORDS = /\b(ate|eat|solids|puree)\b/
const WAKE_WORDS = /\b(woke|awake|wakes|up from)\b/
const ASLEEP_WORDS = /\b(asleep|down|nap|napping|sleeping|fell asleep|bedtime|in bed)\b/
const DIAPER_WORDS = /\b(diaper|nappy|pee|peed|poop|pooped|poo|wet|dirty)\b/
const WET_WORDS = /\b(wet|pee|peed)\b/
const DIRTY_WORDS = /\b(dirty|poop|pooped|poo)\b/
const MED_NAMES = /\b(tylenol|acetaminophen|paracetamol|ibuprofen|motrin|advil|vitamin d3?|gripe water|simethicone)\b/
export const DOSE_ML = new RegExp(String.raw`${RUN_START}(\d+(?:\.\d+)?)\s*${ML}\b`)
const NOW_WORDS = /\b(just now|right now|now)\b/
export const AGO = /(?:^|\D)(\d+)\s*(m|min|mins|minutes|h|hr|hrs|hours?)\s+ago\b/
const CLOCK = /\bat\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/
export const DURATION = /(?:^|\D)(\d+)\s*(h|hr|hrs|hours?|m|min|mins|minutes?)\b(?!\s+ago)/
export const AMOUNT = new RegExp(String.raw`${RUN_START}(\d+(?:\.\d+)?)\s*(${ML}|${OZ})\b`)

export function parseLog(text: string, now: Date, trackers?: readonly TrackerDef[]): CaptureResult {
  const drafts: DraftEvent[] = []
  const unsure: string[] = []
  const courses: MedCourseInput[] = []
  // A time stated once ("at 3 fed 120ml and changed a wet diaper") carries to the clauses after it.
  let carriedAt: number | undefined

  for (const clause of splitClauses(text)) {
    const at = resolveTime(clause, now) ?? carriedAt ?? now.getTime()
    carriedAt = at
    const { course, rest } = parseCourse(clause.toLowerCase())
    // The same medicine said twice may not agree, so the second saying is flagged and not merged.
    const repeated = course !== undefined && courses.some((c) => c.name.toLowerCase() === course.name.toLowerCase())
    if (course && !repeated) courses.push(course)
    // "fed 120 ml and started amoxicillin …" is a feed too: the words of the course are taken out, the others are read.
    const found = parseClause(rest, at, trackers)
    if (found.length === 0 && (!course || repeated)) unsure.push(clause)
    drafts.push(...found)
  }
  return { drafts: mergeMeasures(drafts), unsure, ...(courses.length > 0 ? { courses } : {}) }
}

/** "6,2 kg" is 6.2 kg, not a clause break. A run after "at" or without a unit is left alone. */
function dotDecimals(text: string): string {
  return text.replace(TEMPERATURE_COMMA, '$1.$2').replace(DECIMAL_COMMA_RUN, (match: string, at: string | undefined, run: string, unit: string | undefined) =>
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
  const custom = trackers ? parseCustomTracker(c, at, trackers) : undefined
  // The built-in Temperature tracker is read by parseTemperature, which knows °C from °F; a parent's own tracker wins.
  const builtInTemperature = custom?.kind === 'track' && custom.trackerId === TEMPERATURE_TRACKER_ID
  const own = builtInTemperature ? undefined : custom
  const temperature = own ? undefined : parseTemperature(c, at)
  const builtIn = [pump, temperature, parseMeasure(c, at), parseActivity(c, at), feed, parseSleep(c, at), parseDiaper(c, at), parseMed(c, at)].filter(
    (d): d is DraftEvent => d !== undefined,
  )
  if (builtIn.length > 0) return builtIn
  return own ? [own] : []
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
  if (method === 'breast') {
    const split = parseSideMinutes(c)
    if (split) return { kind: 'feed', at, method, ...split }
  }
  return { kind: 'feed', at, method, amountMl: parseAmountMl(c), side: method === 'breast' ? parseSide(c) : undefined }
}

const SIDE_MIN_CAP = 240
// Minutes only: "1 hour" or "3 oz" beside a side is not a number of minutes.
const MINUTES = String.raw`(?:\s*(?:m|min|mins|minutes?))?\b(?!\s*(?:h|hr|hrs|hours?|oz|ounces?|ml)\b)`
// One pass over the clause, so a number counts for one side only: "left 10 right 5" and "10 left 5 right".
const SIDE_MINUTES = new RegExp(String.raw`\b(left|right)(?:\s+side)?\s*(?:for\s+)?(\d+)${MINUTES}|${RUN_START}(\d+)${MINUTES}\s*(?:on\s+)?(?:the\s+)?(left|right)\b`, 'g')
const EACH_SIDE = new RegExp(String.raw`${RUN_START}(\d+)${MINUTES}\s*(?:on\s+)?each\b|\beach(?:\s+side)?\s*(?:for\s+)?(\d+)${MINUTES}`)
const BOTH_SIDES = new RegExp(String.raw`\bboth(?:\s+sides)?\s*(?:for\s+)?(\d+)${MINUTES}|${RUN_START}(\d+)${MINUTES}\s*(?:on\s+)?both\b`)

function minutesBySide(words: string): Record<'left' | 'right', number> {
  const each = EACH_SIDE.exec(words)
  if (each) {
    const min = Number(each[1] ?? each[2])
    return { left: min, right: min }
  }
  const found = { left: 0, right: 0 }
  for (const m of words.matchAll(SIDE_MINUTES)) found[(m[1] ?? m[4]) as 'left' | 'right'] = Math.min(SIDE_MIN_CAP, Number(m[2] ?? m[3]))
  return found
}

/** "nursed 10 min left 8 min right": minutes on each side of an earlier session. A "20 min ago" is a time, not a length. */
function parseSideMinutes(c: string): Partial<Extract<DraftEvent, { kind: 'feed' }>> | undefined {
  const words = c.replace(AGO, ' ').replace(CLOCK, ' ')
  const { left: leftMin, right: rightMin } = minutesBySide(words)
  if (leftMin + rightMin === 0) {
    const both = BOTH_SIDES.exec(words)
    return both ? { side: 'both', durationMin: Math.min(SIDE_MIN_CAP, Number(both[1] ?? both[2])) } : undefined
  }
  let side: FeedSide = 'right'
  if (leftMin && rightMin) side = 'both'
  else if (leftMin) side = 'left'
  return { side, durationMin: Math.min(SIDE_MIN_CAP, leftMin + rightMin), ...(leftMin ? { leftMin } : {}), ...(rightMin ? { rightMin } : {}) }
}

function parseSleep(c: string, at: number): DraftEvent | undefined {
  if (WAKE_WORDS.test(c)) return { kind: 'sleep', at, phase: 'end' }
  return ASLEEP_WORDS.test(c) ? { kind: 'sleep', at, phase: 'start' } : undefined
}

function diaperContents(c: string): DiaperContents {
  if (!DIRTY_WORDS.test(c)) return 'wet'
  return WET_WORDS.test(c) ? 'both' : 'dirty'
}

// The same words as the diaper form's colour and texture lists, so a typed line and a tapped one read alike.
const STOOL_COLOURS: [string, RegExp][] = [
  ['Yellow', /\byellow\b/],
  ['Green', /\bgreen\b/],
  ['Brown', /\bbrown\b/],
  ['Black', /\bblack\b/],
  ['Red', /\bred\b/],
  ['White/grey', /\b(white|gr[ae]y|chalky|clay)\b/],
]
const STOOL_TEXTURES: [string, RegExp][] = [
  ['Runny', /\brunny\b/],
  ['Liquid', /\bliquid\b/],
  ['Seedy', /\bseedy\b/],
  ['Soft', /\bsoft\b/],
  ['Solid', /\b(solid|hard|firm)\b/],
  ['Mucus', /\bmuc(?:us|ousy)\b/],
]

const STOOL_NOUNS = new Set(['poop', 'pooped', 'poo', 'diaper', 'nappy', 'stool'])
const STOOL_DESCRIBERS = new Set(
  ('yellow green brown black red white grey gray chalky clay runny liquid seedy soft solid hard firm mucus mucousy ' +
    'dirty wet poopy and with was is looks looked very').split(' '),
)
/** "diaper cream" and "diaper rash" are not about the stool. */
const NOT_STOOL_AFTER = new Set(['cream', 'rash', 'bag'])

/** The unbroken run of describing words beside word `from`, walking by `step`. */
function describersBeside(words: readonly string[], from: number, step: 1 | -1): string[] {
  const found: string[] = []
  for (let i = from + step; STOOL_DESCRIBERS.has(words[i]); i += step) found.push(words[i])
  return found
}

/** A colour counts only in a run of describing words beside the poop or diaper, never "the red rug". */
function stoolNote(c: string): string | undefined {
  const all = c.split(/[^a-z]+/)
  const about = all
    .flatMap((word, i) => (STOOL_NOUNS.has(word) && !NOT_STOOL_AFTER.has(all[i + 1]) ? [...describersBeside(all, i, -1), ...describersBeside(all, i, 1)] : []))
    .join(' ')
  const labels = [...STOOL_COLOURS, ...STOOL_TEXTURES].filter(([, pattern]) => pattern.test(about)).map(([label]) => label)
  return labels.length > 0 ? labels.join(', ') : undefined
}

function parseDiaper(c: string, at: number): DraftEvent | undefined {
  if (!DIAPER_WORDS.test(c)) return undefined
  const contents = diaperContents(c)
  const note = contents === 'wet' ? undefined : stoolNote(c)
  return { kind: 'diaper', at, contents, ...(note ? { note } : {}) }
}

function parseMed(c: string, at: number): DraftEvent | undefined {
  const med = MED_NAMES.exec(c)
  if (!med) return undefined
  const dose = DOSE_ML.exec(c)
  return { kind: 'med', at, name: med[1], doseMl: dose ? Number(dose[1]) : undefined }
}

const NOT_BODY_TEMPERATURE = /\b(room|bath|water|outside|bottle|milk)\s+temp(erature)?\b/
// The number has to sit next to "temp" or "fever", so another amount in the sentence is never read as a temperature.
const READING_AFTER = /\b(?:temp|temperature|fever)\b(?:\s+(?:is|was|of|at|reading))*\s*:?\s*(\d{2,3}(?:\.\d)?)(?![\d.]|\s*(?:ml|oz))\s*°?\s*(?:([cf])\b)?/
const READING_BEFORE = /(?:^|[^\d.])(\d{2,3}(?:\.\d)?)\s*°?\s*(?:([cf])\b\s*)?(?:temp|temperature|fever)\b/
const FAHRENHEIT_RANGE = [90, 110] as const
const CELSIUS_RANGE = [32, 43] as const
/** Above this a bare number is Fahrenheit: no baby is 50 degrees Celsius. */
const FAHRENHEIT_FLOOR = 50

/** "temp 100.4", "fever of 38.5 c": a reading on the Temperature tracker. A number outside any real temperature is not guessed. */
function parseTemperature(c: string, at: number): DraftEvent | undefined {
  if (NOT_BODY_TEMPERATURE.test(c)) return undefined
  const words = c.replace(AGO, ' ').replace(CLOCK, ' ')
  const found = READING_AFTER.exec(words) ?? READING_BEFORE.exec(words)
  if (!found) return undefined
  const value = Number(found[1])
  const celsius = found[2] ? found[2] === 'c' : value < FAHRENHEIT_FLOOR
  const [low, high] = celsius ? CELSIUS_RANGE : FAHRENHEIT_RANGE
  if (value < low || value > high) return undefined
  return { kind: 'track', at, trackerId: TEMPERATURE_TRACKER_ID, label: 'Temperature', measure: 'number', value, unit: celsius ? '°C' : '°F' }
}

const COURSE_DAYS = /\b(\d{1,2})\s*days?\b/
const COURSE_PER_DAY = /\b(?:(\d)\s*(?:x|times)\s*(?:a|per|each)?\s*(?:day|daily)|(once|twice|thrice)\s*(?:a\s*day|daily))\b/
// The medicine is the word the amount follows, so "started day care 5 days" names nothing.
const COURSE_NAME = /\b(?:started?|starting|began|begin|on)\s+(?:(?:taking|giving)\s+)?(?:a\s+)?(?:course\s+of\s+)?(vitamin d3?(?:\s+drops)?|gripe water(?:\s+drops)?|[a-z][a-z-]{2,30})(?=\s+(?:for\s+)?(?:\d|once\b|twice\b|thrice\b|course\b))(?:\s+course\b)?|\b(vitamin d3?(?:\s+drops)?|gripe water(?:\s+drops)?|[a-z][a-z-]{2,30})\s+course\b/
const COURSE_DOSE = /^\s*(\d+(?:\.\d+)?)\s*ml\b/
// A course is a medical record, so the sentence has to show it is about medicine: a drug name, or one of these words.
const COURSE_WORDS = /\b(course|prescription|prescribed|antibiotics?|medicine|medication|meds|taking)\b/
const DRUG_NAME = /^(?:cef[a-z]+|ceph[a-z]+|augmentin|[a-z]+(?:cillin|mycin|micin|oxacin|azole|prazole|tidine|statin|olone|sone|cyclovir|mivir|terol|kast))$/
const COURSE_NOTE = /\b(with food|with meals|with milk|after meals|before meals|on an empty stomach)\b/
const COURSE_NOT_NAMES = new Set(['antibiotics', 'medicine', 'medication', 'meds', 'course', 'the', 'day', 'solids', 'formula', 'pumping', 'taking', 'giving', 'demand', 'golf'])
const WORD_COUNTS: Record<string, number> = { once: 1, twice: 2, thrice: 3 }

const isMedicine = (name: string, clause: string): boolean =>
  !COURSE_NOT_NAMES.has(name) && (DRUG_NAME.test(name) || MED_NAMES.test(name) || COURSE_WORDS.test(clause))

/**
 * "started amoxicillin for 10 days 3 times a day with food": a prescription course, not a single dose. `rest` is the clause
 * without the words of the course. Out of range is asked about, never rounded: this is medicine.
 */
function parseCourse(c: string): { course?: MedCourseInput; rest: string } {
  const days = COURSE_DAYS.exec(c)
  const perDay = COURSE_PER_DAY.exec(c)
  const named = COURSE_NAME.exec(c)
  const name = (named?.[1] ?? named?.[2])?.replace(/\s+drops$/, '')
  if (!days || !perDay || !named || !name || !isMedicine(name, c)) return { rest: c }
  const length = Number(days[1])
  const times = perDay[1] ? Number(perDay[1]) : (WORD_COUNTS[perDay[2]] ?? 1)
  if (length < 1 || length > MAX_COURSE_DAYS || times < 1 || times > MAX_COURSE_DOSES) return { rest: c }
  const dose = COURSE_DOSE.exec(c.slice(named.index + named[0].length))
  const note = COURSE_NOTE.exec(c)
  const rest = [named[0], dose?.[0], days[0], perDay[0], note?.[0]].reduce<string>((left, part) => (part ? left.replace(part, ' ') : left), c)
  return {
    course: { name: (name.charAt(0).toUpperCase() + name.slice(1)).replace(/ d(3?)$/, ' D$1'), days: length, perDay: times, note: note?.[1] ?? '', ...(dose ? { doseMl: Number(dose[1]) } : {}) },
    rest,
  }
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
