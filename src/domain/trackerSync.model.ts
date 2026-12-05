export const TRACKER_FIELDS = ['label', 'measure', 'unit', 'icon', 'color', 'quick', 'goal', 'state', 'sort'] as const
export type TrackerField = (typeof TRACKER_FIELDS)[number]

export const MEASURE_TYPES = ['minutes', 'count', 'number', 'done'] as const
export type MeasureType = (typeof MEASURE_TYPES)[number]

export const TRACKER_STATES = ['active', 'hidden'] as const
export type TrackerState = (typeof TRACKER_STATES)[number]

export interface TrackerFieldRow {
  readonly trackerId: string
  readonly field: TrackerField
  readonly value: string
}
