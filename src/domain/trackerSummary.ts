import { MEASURE } from './trackerSync.model'
import { trackerDays } from './activity'
import type { BabyEvent } from './events'
import { formatMinutes } from './summary'
import type { TrackerDef } from './trackerStore.model'

/** What one tracker has logged today, as a short phrase ("None today", "Done today", "25m", "3 oz"). */
export function trackerTodayText(t: TrackerDef, events: readonly BabyEvent[] | undefined, now: number): string {
  const day = trackerDays(events ?? [], t, 1, now)[0]
  if (!day || day.count === 0) return 'None today'
  if (t.measure === MEASURE.done) return 'Done today'
  if (t.measure === MEASURE.minutes) return formatMinutes(day.value)
  const unit = day.unit ? ` ${day.unit}` : ''
  return `${day.value}${unit}`
}
