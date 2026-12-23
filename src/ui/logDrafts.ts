import { MEASURE } from '../domain/trackerSync.model'
import type { DraftEvent } from '../domain/events'
import { bodyUnits, EMPTY_MEASURE_TEXT, hasMeasure, measureDraft } from '../domain/growth'
import type { LogDefaults } from '../domain/logDefaults.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import { resolveWhen } from '../domain/when'
import { BREAST_TABS, type BreastTab, type Build, type ChosenTimes, type LogContext, type LogForm, type LogTab } from './logDrafts.model'
import { OZ, type Unit } from './time'

export type { ChosenTimes, LogContext, LogForm, LogTab } from './logDrafts.model'
export { BREAST_TABS } from './logDrafts.model'

/** True for the nursing and pumping tabs, which share one Breastfeeding card. */
export const isBreastTab = (tab: LogTab): tab is BreastTab => tab === BREAST_TABS.nursing || tab === BREAST_TABS.pumping

/** The tab whose pill is lit: pumping lights the Breastfeeding pill. */
export const pillTab = (tab: LogTab): LogTab => (tab === BREAST_TABS.pumping ? BREAST_TABS.nursing : tab)

export const emptyForm = (med: string, activity: string): LogForm => ({
  tags: [],
  note: '',
  photo: '',
  milk: 'breastmilk',
  amount: null,
  contents: null,
  leftMin: '',
  rightMin: '',
  stoolColor: '',
  stoolTexture: '',
  med,
  dose: '',
  activity,
  minutes: '',
  trackValue: '',
  pumpAmount: '',
  pumpSide: null,
  growth: EMPTY_MEASURE_TEXT,
  vaccine: '',
  vaccineDose: null,
  place: '',
  lot: '',
})

/** A bottle, pump or growth amount is in, so the form must keep the unit it was typed in. */
export const holdsAmount = (form: LogForm): boolean =>
  form.amount !== null || form.pumpAmount.trim() !== '' || Object.values(form.growth).some((v) => v.trim() !== '')

/** Pre-fills repeating choices and typical amounts from the baby's recent log. */
export const prefilledForm = (defaults: LogDefaults, tab: LogTab, activity = defaults.activity): LogForm => ({
  ...emptyForm(defaults.med, activity),
  milk: defaults.milk,
  amount: defaults.amount,
  dose: defaults.dose,
  minutes: tab === BREAST_TABS.pumping ? defaults.pumpMinutes : defaults.minutes,
  pumpAmount: defaults.pumpAmount,
  pumpSide: defaults.pumpSide,
})

/** After a save or a change of tab. What a parent usually repeats stays chosen. */
export const clearedForm = (form: LogForm, defaults?: LogDefaults, tab: LogTab = 'feed'): LogForm =>
  defaults
    ? {
        ...prefilledForm(defaults, tab),
        // Keep what the parent just chose in case events have not reloaded yet.
        milk: form.milk,
        med: form.med || defaults.med,
        activity: form.activity || defaults.activity,
      }
    : { ...emptyForm(form.med, form.activity), milk: form.milk }

/** A whole number of minutes, or undefined when the box is empty or not a positive number. */
export function toMinutes(value: string): number | undefined {
  const n = Math.round(Number(value))
  return value.trim() !== '' && n > 0 ? n : undefined
}

function withNote(note: string, tags: string[] = []): { note?: string } {
  const text = [tags.join(', '), note.trim()].filter(Boolean).join('. ')
  return text ? { note: text } : {}
}

export const millilitres = (value: number, unit: Unit) => Math.round(unit === 'oz' ? value * OZ : value)


const bottle: Build = (form, at, { unit }) => {
  if (form.amount === null) return undefined
  const amountMl = millilitres(form.amount, unit)
  return { kind: 'feed', at, method: 'bottle', milk: form.milk, amountMl: amountMl > 0 ? amountMl : undefined, ...withNote(form.note, form.tags) }
}

/** Nursing typed in by hand: left and right minutes for an earlier session, at the time chosen. */
function typedNursing(form: LogForm, at: number, maxMin: number): DraftEvent | undefined {
  const left = toMinutes(form.leftMin) ?? 0
  const right = toMinutes(form.rightMin) ?? 0
  if (left + right === 0) return undefined
  let side: 'both' | 'left' | 'right' = 'right'
  if (left && right) side = 'both'
  else if (left) side = 'left'
  const cap = (n: number) => Math.min(maxMin, n)
  return { kind: 'feed', at, method: 'breast', side, durationMin: cap(left + right), leftMin: cap(left), rightMin: cap(right), ...withNote(form.note, form.tags) }
}

const breast: Build = (form, at, { nursing, limits }) => (nursing ? { ...nursing, at, ...withNote(form.note, form.tags) } : typedNursing(form, at, limits.nursingMaxMin))

/** "Yellow, Seedy" leads the note of a dirty diaper; a wet one never carries poop details. */
const stoolDetails = (form: LogForm): string[] =>
  form.contents === 'dirty' || form.contents === 'both' ? [form.stoolColor, form.stoolTexture].filter(Boolean) : []

const diaper: Build = (form, at) =>
  form.contents ? { kind: 'diaper', at, contents: form.contents, ...withNote(form.note, [...stoolDetails(form), ...form.tags]) } : undefined

const med: Build = (form, at) => {
  const name = form.med.trim().toLowerCase()
  if (!name) return undefined
  const dose = Number(form.dose)
  return { kind: 'med', at, name, doseMl: dose > 0 && dose <= 50 ? dose : undefined, ...withNote(form.note) }
}

/** Solids are logged at any age: the age advice is a note on screen, never a reason to block Save. */
const solids: Build = (form, at) => (form.note.trim() ? { kind: 'feed', at, method: 'solids', note: form.note.trim() } : undefined)

const note: Build = (form, at) => (form.note.trim() ? { kind: 'note', at, note: form.note.trim(), ...(form.photo ? { photo: form.photo } : {}) } : undefined)

function trackDraft(form: LogForm, at: number, tracker: TrackerDef): DraftEvent | undefined {
  const unit = tracker.unit || undefined
  if (tracker.measure === MEASURE.done) {
    return { kind: 'track', at, trackerId: tracker.id, label: tracker.label, measure: 'done', value: 1, unit, ...withNote(form.note) }
  }
  const raw = form.trackValue.trim()
  if (tracker.measure === MEASURE.count) {
    const val = raw === '' ? 1 : Math.round(Number(raw))
    if (!Number.isFinite(val) || val <= 0) return undefined
    return { kind: 'track', at, trackerId: tracker.id, label: tracker.label, measure: 'count', value: val, unit, ...withNote(form.note) }
  }
  const val = Number(raw)
  if (raw === '' || !Number.isFinite(val) || val < 0) return undefined
  return { kind: 'track', at, trackerId: tracker.id, label: tracker.label, measure: 'number', value: val, unit, ...withNote(form.note) }
}

const activity: Build = (form, at, { trackers }) => {
  if (!form.activity) return undefined
  const tracker = trackers?.find((t) => t.id === form.activity)
  if (!tracker || tracker.measure === MEASURE.minutes) {
    return { kind: 'activity', at, type: form.activity, durationMin: toMinutes(form.minutes), ...withNote(form.note) }
  }
  return trackDraft(form, at, tracker)
}

const pump: Build = (form, at, { unit }) => {
  const value = Number(form.pumpAmount)
  const durationMin = toMinutes(form.minutes)
  if ((!Number.isFinite(value) || value <= 0) && durationMin === undefined) return undefined
  const amountMl = value > 0 ? millilitres(value, unit) : undefined
  return { kind: 'pump', at, amountMl, side: form.pumpSide ?? undefined, durationMin, ...withNote(form.note) }
}

const growth: Build = (form, at, { unit }) => {
  const units = bodyUnits(unit)
  if (!hasMeasure(form.growth, units)) return undefined
  return { kind: 'measure', at, ...measureDraft(form.growth, units), ...withNote(form.note) }
}

const vaccine: Build = (form, at, { vaccineTypes }) => {
  const chosen = vaccineTypes.find((t) => t.id === form.vaccine)
  if (!chosen) return undefined
  return {
    kind: 'vaccine',
    at,
    vaccineId: chosen.id,
    label: chosen.label,
    dose: form.vaccineDose ?? undefined,
    place: form.place.trim() || undefined,
    lot: form.lot.trim() || undefined,
    ...withNote(form.note),
  }
}

const BUILD: Record<Exclude<LogTab, 'sleep'>, Build> = { feed: bottle, breast, diaper, med, note, activity, pump, growth, vaccine, solids }


/** What those choices mean at `now`: the screen renders with its own clock, Save uses the real one. */
export function logTimes({ when, fell, woke }: ChosenTimes, stopwatchStart: number | undefined, now: number) {
  const wokeAt = resolveWhen(woke, now)
  const before = wokeAt ?? now
  return {
    now,
    // An untouched nursing feed started when its stopwatch did.
    at: when === null ? (stopwatchStart ?? now) : resolveWhen(when, now),
    // Falling asleep is read back from the wake-up, so an overnight sleep needs no date.
    fellAt: fell ? resolveWhen(fell, now, { day: before, notAfter: before }) : undefined,
    wokeAt,
  }
}

/** Whether a past sleep's two times can be saved: both read, in order, and not in the future. */
export function sleepRangeOk(fellAt: number | undefined, wokeAt: number | undefined, now: number): boolean {
  return fellAt !== undefined && wokeAt !== undefined && wokeAt > fellAt && wokeAt <= now + 60_000
}

function pastSleep(form: LogForm, { fellAt, wokeAt, now }: LogContext): DraftEvent[] {
  if (fellAt === undefined || wokeAt === undefined || !sleepRangeOk(fellAt, wokeAt, now)) return []
  return [
    { kind: 'sleep', at: fellAt, phase: 'start' },
    { kind: 'sleep', at: wokeAt, phase: 'end', ...withNote(form.note, form.tags) },
  ]
}

/** The entries Save would write. None means there is nothing to save yet, so Save stays off. */
export function logDrafts(tab: LogTab, form: LogForm, context: LogContext): DraftEvent[] {
  if (tab === 'sleep') return pastSleep(form, context)
  if (context.at === undefined) return []
  const draft = BUILD[tab](form, context.at, context)
  return draft ? [draft] : []
}
