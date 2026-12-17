import type { ChildField } from './childSync.model.js'

/** Where a stored baby came from: made on this phone, or received from the household. */
export type ChildOrigin = 'local' | 'remote'

/**
 * One stored field of an extra baby with its sync marks: `dirty` waits to be sent, `fill` sends it onlyIfMissing, and
 * `confirmed` says the server has stored the field. A type alias so it meets the driver's row constraint.
 */
export type ChildFieldDbRow = {
  readonly childId: string
  readonly field: ChildField
  readonly value: string
  readonly dirty: number
  readonly fill: number
  readonly origin: ChildOrigin
  readonly confirmed: number
}

/** Editable fields of an extra baby profile (everything but its id and sync state). */
export type ChildProfilePatch = Partial<Record<Exclude<ChildField, 'state'>, string>>
