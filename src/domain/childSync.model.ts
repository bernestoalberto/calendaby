export const CHILD_FIELDS = ['name', 'birth', 'sex', 'dayStart', 'nightStart', 'wakeWindows', 'napLength', 'tummyGoal', 'photo', 'state'] as const
export type ChildField = (typeof CHILD_FIELDS)[number]

export const CHILD_STATES = ['active', 'hidden'] as const
export type ChildState = (typeof CHILD_STATES)[number]

/** One stored field of an extra baby profile shared across a household. */
export interface ChildFieldRow {
  readonly childId: string
  readonly field: ChildField
  readonly value: string
}

/** A phone's update to one field of an extra baby profile. `onlyIfMissing` fills a gap and never replaces a stored value. */
export interface ChildFieldChange {
  readonly childId: string
  readonly field: ChildField
  readonly value: string
  readonly onlyIfMissing?: boolean
}

/** What a batch may write once the caps are applied, and which babies end hidden so their photo is cleared. */
export interface ChildChangePlan {
  readonly accepted: ChildFieldChange[]
  readonly clearPhotos: string[]
}

/** The household's babies as stored before a batch: every id, and each one's stored state row if any. */
export interface ChildRoster {
  readonly ids: Set<string>
  readonly states: Map<string, string>
  active: number
}
