import { z } from 'zod'
import { NotePhotoId } from './notePhoto.js'

const base = {
  id: z.string().min(1),
  at: z.number().int().positive(), // epoch ms when it happened
  loggedBy: z.string().min(1),
  childId: z.string().min(1).max(40).optional(),
  note: z.string().optional(),
}

const FeedEvent = z.object({
  ...base,
  kind: z.literal('feed'),
  method: z.enum(['bottle', 'breast', 'solids']),
  amountMl: z.number().positive().max(400).optional(),
  side: z.enum(['left', 'right', 'both']).optional(),
  milk: z.enum(['breastmilk', 'formula']).optional(),
  durationMin: z.number().int().positive().max(240).optional(),
  leftMin: z.number().int().nonnegative().max(240).optional(),
  rightMin: z.number().int().nonnegative().max(240).optional(),
})

const SleepEvent = z.object({
  ...base,
  kind: z.literal('sleep'),
  phase: z.enum(['start', 'end']),
})

const DiaperEvent = z.object({
  ...base,
  kind: z.literal('diaper'),
  contents: z.enum(['wet', 'dirty', 'both']),
})

const MedEvent = z.object({
  ...base,
  kind: z.literal('med'),
  name: z.string().min(1),
  doseMl: z.number().positive().max(50).optional(),
})

/** Links a note to a doctor visit. Its text stays out of the handoff and goes to the AI only when the parent taps "Suggest reminders" on it. */
const VisitLink = z.object({
  appointmentId: z.string().min(1).optional(),
  title: z.string().min(1).optional(),
})

/** No length limit on `note`: visit notes can be long. */
const NoteEvent = z.object({
  ...base,
  kind: z.literal('note'),
  note: z.string().min(1),
  visit: VisitLink.optional(),
  /** The id of a picture kept apart from the event (see notePhoto.ts); the event never holds image data. */
  photo: NotePhotoId.optional(),
})

/** Tummy time, bath, play. `type` is an id from the `activity_types` table, so new ones need no code. */
const ActivityEvent = z.object({
  ...base,
  kind: z.literal('activity'),
  type: z.string().min(1),
  durationMin: z.number().int().positive().max(600).optional(),
})

const PumpEvent = z.object({
  ...base,
  kind: z.literal('pump'),
  amountMl: z.number().positive().max(600).optional(),
  side: z.enum(['left', 'right', 'both']).optional(),
  durationMin: z.number().int().positive().max(240).optional(),
})

/** Head, length and weight, stored metric. The ranges cover a baby up to 3 years old. */
const MeasureBase = z.object({
  ...base,
  kind: z.literal('measure'),
  weightG: z.number().int().min(500).max(25_000).optional(),
  lengthMm: z.number().int().min(250).max(1_100).optional(),
  headMm: z.number().int().min(200).max(600).optional(),
})
const hasValue = (e: { weightG?: number; lengthMm?: number; headMm?: number }) =>
  e.weightG !== undefined || e.lengthMm !== undefined || e.headMm !== undefined
const NEEDS_VALUE = { message: 'Add a weight, length or head size' }

export const MeasureEvent = MeasureBase.refine(hasValue, NEEDS_VALUE)

/**
 * A parent's answer about one milestone (see src/knowledge/milestones.ts). The latest answer for an item counts, so changing
 * your mind is a new entry. `text` is kept so the Timeline can show it without looking the item up.
 */
export const MilestoneEvent = z.object({
  ...base,
  kind: z.literal('milestone'),
  milestoneId: z.string().regex(/^\d{1,2}-(social|language|cognitive|movement)-\d{1,2}$/),
  state: z.enum(['yes', 'not_yet', 'unsure']),
  text: z.string().min(1).max(240),
})

/**
 * A vaccination given. `vaccineId` is an id from the `vaccine_type` table (a parent can add their own); `label` is kept
 * so the Timeline can show it without a lookup. `at` is the day it was given. Free text is capped.
 */
export const VaccineEvent = z.object({
  ...base,
  kind: z.literal('vaccine'),
  vaccineId: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(40),
  label: z.string().min(1).max(80),
  dose: z.number().int().min(1).max(5).optional(),
  place: z.string().max(80).optional(),
  lot: z.string().max(40).optional(),
})

/**
 * A count, number or done entry for a shared custom tracker. Minutes trackers keep using `activity`
 * so older apps can still read them; `label` and `unit` are stored on the event for Timeline display.
 */
const TrackEvent = z.object({
  ...base,
  kind: z.literal('track'),
  trackerId: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  label: z.string().min(1).max(30),
  measure: z.enum(['count', 'number', 'done']),
  value: z.number().min(0).max(100_000),
  unit: z.string().max(16).optional(),
})

export const BabyEvent = z.discriminatedUnion('kind', [
  FeedEvent,
  SleepEvent,
  DiaperEvent,
  MedEvent,
  NoteEvent,
  ActivityEvent,
  PumpEvent,
  MeasureEvent,
  MilestoneEvent,
  VaccineEvent,
  TrackEvent,
])
export type BabyEvent = z.infer<typeof BabyEvent>

/** Distributes Omit across the union so each variant keeps its own fields. */
export type DraftEvent = BabyEvent extends infer E
  ? E extends BabyEvent
    ? Omit<E, 'id' | 'loggedBy'>
    : never
  : never

const omitStored = { id: true, loggedBy: true } as const

/** Runtime check for events proposed outside the app (e.g. by the agent) before they reach the store. */
export const DraftEventSchema = z.discriminatedUnion('kind', [
  FeedEvent.omit(omitStored),
  SleepEvent.omit(omitStored),
  DiaperEvent.omit(omitStored),
  MedEvent.omit(omitStored),
  NoteEvent.omit(omitStored),
  ActivityEvent.omit(omitStored),
  PumpEvent.omit(omitStored),
  MeasureBase.omit(omitStored).refine(hasValue, NEEDS_VALUE),
  MilestoneEvent.omit(omitStored),
  VaccineEvent.omit(omitStored),
  TrackEvent.omit(omitStored),
])
