import type { TrackerDef } from '../domain/trackerStore.model'
import type { AlertHaptic, AlertVibration } from '../domain/trackerSync.model'

export type TrackerAlertFieldsPick = Pick<
  TrackerDef,
  'alertMin' | 'alertRepeat' | 'alertVibrate' | 'alertHaptic' | 'alertHapticPattern' | 'alertMessage'
>

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string }

export interface TrackerAlertDraft {
  readonly alertMin: string
  readonly alertRepeat: boolean
  readonly alertVibrate: AlertVibration
  readonly alertHaptic: AlertHaptic
  readonly alertHapticPattern: string
  readonly alertMessage: string
}
