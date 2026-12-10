import type { BabyEvent } from './events.js'

/** A note written about a doctor visit. Its text stays on the phone and with the family. */
export type VisitNote = Extract<BabyEvent, { kind: 'note' }> & { visit: NonNullable<Extract<BabyEvent, { kind: 'note' }>['visit']> }
