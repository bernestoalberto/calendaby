import { randomUUID } from 'node:crypto'
import { parseLog } from '../src/agents/capture.js'
import { activityLabel, DEFAULT_ACTIVITY_TYPES } from '../src/domain/activities.js'
import { findDuplicate } from '../src/domain/duplicateEvents.js'
import { BabyEvent, type DraftEvent } from '../src/domain/events.js'
import { parseSchedule } from '../src/domain/schedule.js'
import { DEFAULT_TIMING_CONFIG } from '../src/domain/timingConfig.js'
import { isTimeZone, shiftToZone, TIME_ZONE_KEY } from '../src/domain/timeZone.js'
import { OZ, type Unit } from '../src/ui/time.js'
import type { SharedStore } from './household.js'
import type { VoiceContext, VoiceLogInput, VoiceLogResult, VoiceRequest, VoiceUndoResult } from './voice.model.js'

/** The assistants that can log by voice, with the name shown after the parent's ("Ernesto via Gemini"). */
export const VOICE_SOURCES = { gemini: 'Gemini', alexa: 'Alexa', home: 'Google Home' } as const
const DAY_MS = 24 * 60 * 60 * 1000
/** How far back a voice undo reaches: long enough to catch a mistake just heard, short enough not to remove older entries. */
export const UNDO_WINDOW_MS = 10 * 60 * 1000
const FALLBACK_ZONE = 'UTC'
const FALLBACK_BABY = 'Baby'

export const NO_HOUSEHOLD_REPLY = 'Open Calendaby on your phone and sign in first, so your family log is ready.'
export const NOTHING_REPLY = "I didn't catch anything to log. Try saying: she drank 4 ounces."
export const NOTHING_TO_UNDO_REPLY = 'There is nothing you logged by voice in the last 10 minutes to undo.'
const COURSE_REPLY = 'Start medicine courses in the app. I did not save that one.'

/**
 * The speaker's household and what replies need from it, or undefined when they have none yet. `shift` moves a moment
 * so this process's local clock reads the household's clock (see shiftToZone), because the domain code reads local time.
 */
export async function voiceContext(store: SharedStore, { userId, now, source }: VoiceRequest, lookbackMs: number): Promise<VoiceContext | undefined> {
  const householdId = await store.householdOf(userId)
  if (!householdId) return undefined
  const nowMs = now.getTime()
  const [settings, members, events] = await Promise.all([
    store.syncSettings(householdId, []),
    store.members(householdId),
    store.recentEvents(householdId, nowMs - lookbackMs),
  ])
  const setting = (key: string) => settings.find((s) => s.key === key)?.value
  const savedZone = setting(TIME_ZONE_KEY)
  const zone = savedZone && isTimeZone(savedZone) ? savedZone : FALLBACK_ZONE
  const name = members.find((m) => m.userId === userId)?.name ?? 'Parent'
  return {
    householdId,
    events,
    nowMs,
    zone,
    shift: shiftToZone(zone, nowMs),
    unit: setting('unit') === 'oz' ? 'oz' : 'ml',
    baby: setting('baby') || FALLBACK_BABY,
    birth: setting('birth') || undefined,
    schedule: parseSchedule({ dayStart: setting('dayStart'), nightStart: setting('nightStart'), wakeWindows: setting('wakeWindows'), napLength: setting('napLength') }),
    loggedBy: `${name} via ${VOICE_SOURCES[source]}`,
  }
}

/** Logs a spoken sentence into the speaker's household and says back what was stored, in the household's time zone. */
export async function voiceLog(store: SharedStore, input: VoiceLogInput, newId: () => string = randomUUID): Promise<VoiceLogResult> {
  const ctx = await voiceContext(store, input, DAY_MS)
  if (!ctx) return { stored: [], repeated: [], unsure: [], reply: NO_HOUSEHOLD_REPLY }

  const parsed = parseLog(input.text, new Date(ctx.nowMs + ctx.shift))
  const drafts = parsed.drafts.map((d): DraftEvent => ({ ...d, at: d.at - ctx.shift }))

  const windowMs = DEFAULT_TIMING_CONFIG.duplicateWindowSec * 1000
  const stored: BabyEvent[] = []
  const repeated: BabyEvent[] = []
  for (const draft of drafts) {
    const existing = findDuplicate([...ctx.events, ...stored], draft, windowMs)
    if (existing) repeated.push(existing)
    else stored.push(BabyEvent.parse({ ...draft, id: newId(), loggedBy: ctx.loggedBy }))
  }
  await store.putEvents(ctx.householdId, stored)

  const say = (e: BabyEvent) => `${spokenEntry(e, ctx.unit)} at ${spokenClock(e.at, ctx.zone)}`
  const sentences = [
    stored.length > 0 ? `Logged ${stored.map(say).join(' and ')}.` : '',
    repeated.length > 0 ? `Already logged: ${repeated.map(say).join(' and ')}.` : '',
    parsed.unsure.length > 0 ? `I didn't understand "${parsed.unsure.join('", "')}". Open Calendaby to add it.` : '',
    parsed.courses ? COURSE_REPLY : '',
  ].filter(Boolean)
  return { stored, repeated, unsure: parsed.unsure, reply: sentences.join(' ') || NOTHING_REPLY }
}

/** Removes the newest entry this parent logged through this assistant, timed within the last 10 minutes. */
export async function voiceUndo(store: SharedStore, input: VoiceRequest): Promise<VoiceUndoResult> {
  const ctx = await voiceContext(store, input, UNDO_WINDOW_MS)
  if (!ctx) return { reply: NO_HOUSEHOLD_REPLY }
  // Only the entry's own time is stored, not when it was said, so "fed at 3" said at 5 is already out of reach.
  const last = ctx.events.filter((e) => e.loggedBy === ctx.loggedBy).at(-1)
  if (!last) return { reply: NOTHING_TO_UNDO_REPLY }
  await store.deleteEvents(ctx.householdId, [last.id])
  return { removed: last, reply: `Removed ${spokenEntry(last, ctx.unit)} at ${spokenClock(last.at, ctx.zone)}.` }
}

export function spokenClock(at: number, zone: string): string {
  return new Date(at).toLocaleTimeString('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' })
}

export function spokenAmount(ml: number, unit: Unit): string {
  return unit === 'oz' ? `${Math.round((ml / OZ) * 4) / 4} ounce` : `${Math.round(ml)} milliliter`
}

/** "2 hours 5 minutes", "1 minute". */
export function spokenDuration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = Math.round(minutes % 60)
  const part = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '')
  return [part(h, 'hour'), part(m, 'minute')].filter(Boolean).join(' ') || 'less than a minute'
}

/** A short phrase for speech: "a 4 ounce bottle", "a wet diaper". */
export function spokenEntry(e: BabyEvent, unit: Unit): string {
  switch (e.kind) {
    case 'feed':
      if (e.method === 'breast') return e.side && e.side !== 'both' ? `a nursing feed on the ${e.side}` : 'a nursing feed'
      if (e.method === 'solids') return 'solids'
      return e.amountMl ? `a ${spokenAmount(e.amountMl, unit)} bottle` : 'a bottle'
    case 'sleep':
      return e.phase === 'start' ? 'sleep' : 'waking up'
    case 'diaper':
      return e.contents === 'both' ? 'a wet and dirty diaper' : `a ${e.contents} diaper`
    case 'med':
      return e.name
    case 'pump':
      return e.amountMl ? `pumping, ${spokenAmount(e.amountMl, unit)}` : 'pumping'
    case 'activity':
      return activityLabel(DEFAULT_ACTIVITY_TYPES, e.type).toLowerCase()
    case 'measure':
      return 'a growth measurement'
    case 'note':
      return 'a note'
    case 'milestone':
      return e.text
    case 'vaccine':
      return e.label
    case 'track':
      return e.label
  }
}
