import type { Appointment } from '../src/domain/appointments.js'
import type { CalEvent } from './calendar.js'
import type { FlaggedAppointment, FlaggedCalendarEvent, HealthMatcher, HealthTerm, VisitText } from './healthTerms.model.js'

const REGEX_SYNTAX = /[.*+?^${}()|[\]\\]/g
const WORD_CHAR = String.raw`[\p{L}\p{N}]`
const STARTS_WITH_WORD = new RegExp(`^${WORD_CHAR}`, 'u')
const ENDS_WITH_WORD = new RegExp(`${WORD_CHAR}$`, 'u')
const NOT_AFTER_WORD = `(?<!${WORD_CHAR})`
const NOT_BEFORE_WORD = `(?!${WORD_CHAR})`
// The last digit of "2", "3pm" or "3:00", then optional spaces.
const NOT_AFTER_NUMBER = String.raw`(?<!\d(?:\s*[ap]\.?m\.?)?\s*)`
// "check up" is also written "check-up" and "checkup".
const WORD_GAP = String.raw`[\s/-]*`
const PLURAL_MIN_LENGTH = 4

/** The term as a pattern: its own characters are plain text, and it matches whole words only. */
function termPattern({ term: text, notAfterNumber }: HealthTerm): RegExp {
  const words = text.split(/\s+/).map((word) => word.replace(REGEX_SYNTAX, String.raw`\$&`))
  const start = STARTS_WITH_WORD.test(text) ? NOT_AFTER_WORD : ''
  const number = notAfterNumber ? NOT_AFTER_NUMBER : ''
  const plural = text.length >= PLURAL_MIN_LENGTH ? 's?' : ''
  const end = ENDS_WITH_WORD.test(text) ? `${plural}${NOT_BEFORE_WORD}` : ''
  return new RegExp(`${start}${number}${words.join(WORD_GAP)}${end}`, 'giu')
}

const compile = (terms: readonly HealthTerm[]): HealthMatcher[] =>
  terms.map((term) => ({ kind: term.kind, skipLocation: term.skipLocation, pattern: termPattern(term) }))

// search() rather than test(): a global pattern would remember where its last test stopped.
const has = (text: string, { pattern }: HealthMatcher) => text.search(pattern) >= 0

function mentions(matchers: HealthMatcher[], kind: 'include' | 'exclude', { names, location }: VisitText): boolean {
  return matchers.some((m) => m.kind === kind && (names.some((name) => has(name, m)) || (!m.skipLocation && has(location, m))))
}

/** Whether a term rules the visit out, once the phrases that only look like one ("Dr. Vet") are taken away. */
function excluded(matchers: HealthMatcher[], { names, location }: VisitText): boolean {
  const excepts = matchers.filter((m) => m.kind === 'except')
  const without = (text: string, list: HealthMatcher[]) => list.reduce((rest, m) => rest.replace(m.pattern, ' '), text)
  const placeExcepts = excepts.filter((m) => !m.skipLocation)
  return mentions(matchers, 'exclude', { names: names.map((name) => without(name, excepts)), location: without(location, placeExcepts) })
}

/** Mail import already looked for visits, so an appointment counts unless a term rules it out; the parent's yes is final. */
export function flagAppointments(terms: readonly HealthTerm[], list: Appointment[]): FlaggedAppointment[] {
  const matchers = compile(terms)
  return list.map((a) => {
    const text = { names: [a.title, a.provider ?? ''], location: a.location ?? '' }
    return { ...a, health: a.status === 'confirmed' || !excluded(matchers, text) }
  })
}

/**
 * A calendar holds everything, so an event counts only when a term says so. The location helps decide and is dropped here:
 * neither the app nor the model gets it.
 */
export function flagCalendarEvents(terms: readonly HealthTerm[], events: CalEvent[]): FlaggedCalendarEvent[] {
  const matchers = compile(terms)
  return events.map(({ location = '', ...event }) => {
    const text = { names: [event.title], location }
    return { ...event, health: mentions(matchers, 'include', text) && !excluded(matchers, text) }
  })
}
