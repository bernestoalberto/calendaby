import { MEASURE } from './trackerSync.model'
import type { DraftEvent } from './events.js'
import type { TrackerDef } from './trackerStore.model.js'

const MINUTES_DEFAULT_CHIPS: readonly number[] = [5, 10, 15]
const COUNT_DEFAULT_CHIPS: readonly number[] = [1]
const NO_CHIPS: readonly number[] = []
const DONE_VALUE = 1

/** The quick amounts for a tracker: its own chips, else the measure's defaults. */
export function quickChips(t: TrackerDef): readonly number[] {
  if (t.quick.length > 0) return t.quick
  if (t.measure === MEASURE.minutes) return MINUTES_DEFAULT_CHIPS
  if (t.measure === MEASURE.count) return COUNT_DEFAULT_CHIPS
  return NO_CHIPS
}

/** The entry for `value` of a tracker: minutes trackers log an activity with the tracker id as type, others a track entry. */
export function trackerDraft(t: TrackerDef, value: number, at: number): DraftEvent {
  if (t.measure === MEASURE.minutes) return { kind: 'activity', at, type: t.id, durationMin: value }
  return { kind: 'track', at, trackerId: t.id, label: t.label, measure: t.measure, value, unit: t.unit || undefined }
}

/**
 * The one-tap entry for a tracker at `at`: done logs 1, count logs its first chip. Minutes and number trackers have
 * no sensible default amount, so they return undefined and need the log sheet.
 */
export function defaultQuickDraft(t: TrackerDef, at: number): DraftEvent | undefined {
  if (t.measure === MEASURE.done) return trackerDraft(t, DONE_VALUE, at)
  if (t.measure === MEASURE.count) return trackerDraft(t, quickChips(t)[0], at)
  return undefined
}
