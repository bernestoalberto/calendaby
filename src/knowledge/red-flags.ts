import type { RedFlag, Screen } from './red-flags.model.js'

const DOSING_PATTERNS: readonly string[] = [
  String.raw`\bdos(?:e|age|ing)\b`,
  String.raw`\bhow (?:much|many) .*\b(?:medicine|syrup)\b`,
  String.raw`\b(?:tylenol|motrin|advil|acetaminophen|ibuprofen|paracetamol)\b`,
]

const patternCache = new Map<string, RegExp>()

function compilePattern(source: string): RegExp {
  const cached = patternCache.get(source)
  if (cached) return cached
  const compiled = new RegExp(source, 'i')
  patternCache.set(source, compiled)
  return compiled
}

function matches(patterns: readonly string[], text: string): boolean {
  return patterns.some((p) => compilePattern(p).test(text))
}

/** The flag the diaper form checks a picked poop colour against (seed `redFlags-v2`). */
export const STOOL_COLOUR_FLAG_ID = 'stool-colour'

/** The flag shown after a low temperature reading is logged (seed `redFlags-v3`). */
export const LOW_TEMPERATURE_FLAG_ID = 'low-temperature'

export const DOSING_REPLY =
  'I cannot give medicine doses. The right dose depends on weight and the exact product, so ask the pediatrician or a pharmacist. Under 3 months, call the pediatrician before giving any medicine. Never give aspirin unless the doctor says so.'

/** Keyword safety net over a parent's message using red flags loaded from the database. */
export function screen(text: string, ageWeeks: number | undefined, redFlags: readonly RedFlag[]): Screen {
  const flags = redFlags.filter(
    (f) => matches(f.patterns, text) && (ageWeeks === undefined || (ageWeeks >= f.from && ageWeeks < f.to)),
  )
  return { flags, dosing: matches(DOSING_PATTERNS, text) }
}
