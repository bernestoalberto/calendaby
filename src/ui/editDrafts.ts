import { DraftEventSchema, type BabyEvent, type DraftEvent } from '../domain/events'
import { MIN_FEED } from '../domain/feedGuidance'
import type { FeedMax } from '../domain/feedMax.model'
import { bodyUnits, EMPTY_MEASURE_TEXT, measureDraft, measureInputText } from '../domain/growth'
import { sleepTimeProblem } from '../domain/sleepWhen'
import { sleepPairs } from '../domain/summary'
import type { EditForm, EventEdit, SleepContext, SleepPartner, SleepSpan } from './editDrafts.model'
import { OZ, type Unit } from './time'

const toDisplay = (ml: number | undefined, unit: Unit) => {
  if (ml === undefined) return ''
  return String(unit === 'oz' ? Math.round((ml / OZ) * 100) / 100 : Math.round(ml))
}
const toMl = (value: string, unit: Unit) => {
  if (value.trim() === '') return undefined
  return Number(value) * (unit === 'oz' ? OZ : 1)
}
const toInt = (value: string) => (value.trim() === '' ? undefined : Number(value))
const text = (value: string | number | undefined) => String(value ?? '')
const toDraft = ({ id: _id, loggedBy: _by, ...rest }: BabyEvent) => rest as DraftEvent

/** Keeps only digits and at most one decimal point for numeric text fields. */
export function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replaceAll(/[^0-9.]/g, '')
  const dot = cleaned.indexOf('.')
  if (dot === -1) return cleaned
  return `${cleaned.slice(0, dot + 1)}${cleaned.slice(dot + 1).replaceAll('.', '')}`
}

const BLANK: Omit<EditForm, 'note' | 'unit'> = {
  amount: '',
  method: 'bottle',
  side: '',
  milk: '',
  leftMin: '',
  rightMin: '',
  contents: 'wet',
  name: '',
  dose: '',
  activity: '',
  minutes: '',
  pumpAmount: '',
  pumpSide: '',
  growth: EMPTY_MEASURE_TEXT,
  vaccineDose: '',
  place: '',
  lot: '',
  trackMeasure: '',
  trackValue: '',
  trackUnit: '',
}

type Kind = BabyEvent['kind']
type Of<K extends Kind> = Extract<BabyEvent, { kind: K }>

/** How each kind fills the boxes, and what the boxes put back into the entry. */
const KINDS: { [K in Kind]?: { read: (e: Of<K>, unit: Unit) => Partial<EditForm>; write: (form: EditForm, unit: Unit) => Record<string, unknown> } } = {
  feed: {
    read: (e, unit) => ({
      amount: toDisplay(e.amountMl, unit),
      method: e.method,
      side: text(e.side),
      milk: text(e.milk),
      leftMin: text(e.leftMin),
      rightMin: text(e.rightMin),
    }),
    write: (form, unit) => {
      const breast = form.method === 'breast'
      return {
        method: form.method,
        amountMl: form.method === 'solids' ? undefined : toMl(form.amount, unit),
        side: breast && form.side ? form.side : undefined,
        milk: form.method === 'bottle' && form.milk ? form.milk : undefined,
        leftMin: breast ? toInt(form.leftMin) : undefined,
        rightMin: breast ? toInt(form.rightMin) : undefined,
      }
    },
  },
  diaper: { read: (e) => ({ contents: e.contents }), write: (form) => ({ contents: form.contents }) },
  med: {
    read: (e) => ({ name: e.name, dose: text(e.doseMl) }),
    write: (form) => ({ name: form.name.trim(), doseMl: toMl(form.dose, 'ml') }),
  },
  activity: {
    read: (e) => ({ activity: e.type, minutes: text(e.durationMin) }),
    write: (form) => ({ type: form.activity, durationMin: toInt(form.minutes) }),
  },
  pump: {
    read: (e, unit) => ({ pumpAmount: toDisplay(e.amountMl, unit), pumpSide: text(e.side), minutes: text(e.durationMin) }),
    write: (form, unit) => ({ amountMl: toMl(form.pumpAmount, unit), side: form.pumpSide || undefined, durationMin: toInt(form.minutes) }),
  },
  measure: {
    read: (e, unit) => ({
      growth: {
        weight: measureInputText('weight', e.weightG, bodyUnits(unit)),
        length: measureInputText('length', e.lengthMm, bodyUnits(unit)),
        head: measureInputText('head', e.headMm, bodyUnits(unit)),
      },
    }),
    write: (form, unit) => measureDraft(form.growth, bodyUnits(unit)),
  },
  vaccine: {
    read: (e) => ({ vaccineDose: text(e.dose), place: text(e.place), lot: text(e.lot) }),
    write: (form) => ({ dose: toInt(form.vaccineDose), place: form.place.trim() || undefined, lot: form.lot.trim() || undefined }),
  },
  track: {
    read: (e) => ({ trackMeasure: e.measure, trackValue: String(e.value), trackUnit: e.unit ?? '' }),
    write: (form) => ({ value: form.trackMeasure === 'done' ? 1 : toInt(form.trackValue) }),
  },
}

// The table is keyed by kind, so the entry handed to `read` is always the matching one.
const kindOf = (e: BabyEvent) => KINDS[e.kind] as { read: (e: BabyEvent, unit: Unit) => Partial<EditForm>; write: (form: EditForm, unit: Unit) => Record<string, unknown> } | undefined

export function editForm(e: BabyEvent, unit: Unit): EditForm {
  return { ...BLANK, unit, note: e.note ?? '', ...kindOf(e)?.read(e, unit) }
}

/** Validate that edited bottle amounts stay within the minimum and the parent's maximum; an amount left as logged is not rechecked. */
function bottleAmountProblem(e: BabyEvent, form: EditForm | undefined, limit: FeedMax): string | undefined {
  if (!form || e.kind !== 'feed' || form.method !== 'bottle') return undefined
  const raw = form.amount.trim()
  if (raw === '' || (e.kind === 'feed' && raw === toDisplay(e.amountMl, form.unit))) return undefined
  const n = Number(raw)
  const min = MIN_FEED[form.unit]
  const max = limit[form.unit]
  if (!Number.isFinite(n) || n < min || n > max) {
    return `Bottle amount must be between ${min} and ${max} ${form.unit === 'oz' ? 'oz' : 'mL'}`
  }
  return undefined
}

/** The entry with its new time; the first one also takes the boxes. A string says why it cannot be saved. */
function editOne(e: BabyEvent, at: number | undefined, form: EditForm | undefined, limit: FeedMax): EventEdit | string {
  if (at === undefined) return 'Enter a valid time'
  const bottleError = bottleAmountProblem(e, form, limit)
  if (bottleError) return bottleError
  const changed = form ? { note: form.note.trim() || undefined, ...kindOf(e)?.write(form, form.unit) } : {}
  const parsed = DraftEventSchema.safeParse({ ...toDraft(e), at, ...changed })
  if (!parsed.success) return parsed.error.issues[0]?.message ?? 'Check the values'
  return { id: e.id, draft: parsed.data }
}

/** When the sheet holds both halves of a sleep, they have to stay in order and in the past. */
function pairProblem(edits: EventEdit[], now: number): string | undefined {
  const timeOf = (phase: 'start' | 'end') => edits.find((e) => e.draft.kind === 'sleep' && e.draft.phase === phase)?.draft.at
  const startAt = timeOf('start')
  const endAt = timeOf('end')
  if (startAt === undefined || endAt === undefined) return undefined
  return sleepTimeProblem('end', endAt, now, startAt)
}

/** One half edited alone still has to fit the half that is not on the sheet. */
function halfProblem(edits: EventEdit[], now: number, partner: SleepPartner | undefined): string | undefined {
  const [only, other] = edits
  if (other || only?.draft.kind !== 'sleep') return undefined
  const { phase, at } = only.draft
  const startedAt = partner?.phase === 'start' ? partner.at : undefined
  const own = sleepTimeProblem(phase, at, now, startedAt)
  if (own || partner?.phase !== 'end') return own
  return sleepTimeProblem('end', partner.at, now, at)
}

/** Where the edited sleep begins and ends; a sleep still running ends now. */
export function editedSleep(events: BabyEvent[], times: (number | undefined)[], now: number, partner?: SleepPartner, running?: boolean): SleepSpan {
  const timeOf = (phase: SleepPartner['phase']) => {
    const i = events.findIndex((e) => e.kind === 'sleep' && e.phase === phase)
    if (i >= 0) return times[i]
    return partner?.phase === phase ? partner.at : undefined
  }
  return { start: timeOf('start'), end: timeOf('end') ?? (running ? now : undefined) }
}

/** What to write for one entry, or the start and end of a sleep; a string says what is wrong. */
export function editDrafts(events: BabyEvent[], times: (number | undefined)[], form: EditForm, now: number, partner: SleepPartner | undefined, limit: FeedMax): EventEdit[] | string {
  const edits: EventEdit[] = []
  for (const [i, e] of events.entries()) {
    const edit = editOne(e, times[i], i === 0 ? form : undefined, limit)
    if (typeof edit === 'string') return edit
    edits.push(edit)
  }
  return halfProblem(edits, now, partner) ?? pairProblem(edits, now) ?? edits
}

/** The other half of this very entry's sleep, if it was logged, and whether that sleep is still running. */
export function sleepContext(events: BabyEvent[], entry: BabyEvent | undefined): SleepContext {
  const pairs = sleepPairs(events)
  const pair = pairs.find((p) => p.start.id === entry?.id || p.end?.id === entry?.id)
  if (!pair) return { partner: undefined, running: false }
  if (pair.end?.id === entry?.id) return { partner: { phase: 'start', at: pair.start.at }, running: false }
  if (pair.end) return { partner: { phase: 'end', at: pair.end.at }, running: false }
  return { partner: undefined, running: pair === pairs.at(-1) }
}
