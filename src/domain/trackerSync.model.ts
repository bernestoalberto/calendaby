export const TRACKER_FIELDS = ['label', 'measure', 'unit', 'icon', 'color', 'quick', 'goal', 'alertMin', 'alertRepeat', 'alertVibrate', 'alertHaptic', 'alertHapticPattern', 'alertMessage', 'state', 'sort', 'schedule'] as const
export type TrackerField = (typeof TRACKER_FIELDS)[number]

export const ALERT_VIBRATIONS = ['pulse', 'short', 'long', 'off'] as const
export type AlertVibration = (typeof ALERT_VIBRATIONS)[number]

export const ALERT_HAPTICS = ['success', 'warning', 'heavy', 'medium', 'light', 'custom', 'off'] as const
export type AlertHaptic = (typeof ALERT_HAPTICS)[number]

export const MEASURE_TYPES = ['minutes', 'count', 'number', 'done'] as const
export type MeasureType = (typeof MEASURE_TYPES)[number]

/** Names for the measure types, so code never spells them as bare strings. */
export const MEASURE = { minutes: 'minutes', count: 'count', number: 'number', done: 'done' } as const satisfies Record<MeasureType, MeasureType>

export const TRACKER_STATES = ['active', 'hidden'] as const
export type TrackerState = (typeof TRACKER_STATES)[number]

export interface TrackerFieldRow {
  readonly trackerId: string
  readonly field: TrackerField
  readonly value: string
}
