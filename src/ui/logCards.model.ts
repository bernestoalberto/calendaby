import type { TrackerDef } from '../domain/trackerStore.model'

/** The quick-pick buttons above a value or minutes field. */
export interface PresetValuesProps {
  values: readonly number[]
  current: string
  unitSuffix: string
  onPick: (v: string) => void
  /** Set for a tracker's own values, so temperatures get their band colour. */
  tracker?: Pick<TrackerDef, 'id' | 'unit'>
}
