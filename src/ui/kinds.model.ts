import type { TrackerDef } from '../domain/trackerStore.model'

/** The tracker definitions a `track` entry's name is resolved from (only id and current label are needed). */
export type TrackerNames = readonly Pick<TrackerDef, 'id' | 'label'>[]
