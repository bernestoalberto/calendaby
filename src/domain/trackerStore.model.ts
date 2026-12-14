import type { AlertHaptic, AlertVibration, MeasureType, TrackerState } from './trackerSync.model.js'

export interface TrackerDef {
  readonly id: string
  readonly label: string
  readonly measure: MeasureType
  readonly unit: string
  readonly icon: string
  readonly color: string
  readonly quick: readonly number[]
  readonly goal: number | null
  readonly alertMin: number | null
  readonly alertRepeat: boolean
  readonly alertVibrate: AlertVibration
  readonly alertHaptic: AlertHaptic
  readonly alertHapticPattern: string
  readonly alertMessage: string
  readonly state: TrackerState
  readonly pinned: boolean
  readonly sort: number
  readonly schedule: string
}

export type TrackerDbRow = {
  readonly id: string
  readonly label: string
  readonly measure: string
  readonly unit: string
  readonly icon: string
  readonly color: string
  readonly quick: string
  readonly goal: string
  readonly alertMin: string
  readonly alertRepeat: string
  readonly alertVibrate: string
  readonly alertHaptic: string
  readonly alertHapticPattern: string
  readonly alertMessage: string
  readonly state: string
  readonly pinned: number
  readonly sort: number
  readonly schedule: string
}

export type TrackerIcon = {
  readonly id: string
  readonly label: string
}

export type TrackerColor = {
  readonly id: string
  readonly label: string
  readonly hex: string
}

export type MeasureTypeOption = {
  readonly id: MeasureType
  readonly label: string
  readonly hint: string
}

type TrackerOptionalInputs = Pick<
  TrackerDef,
  'unit' | 'icon' | 'color' | 'quick' | 'goal' | 'alertMin' | 'alertRepeat' | 'alertVibrate' | 'alertHaptic' | 'alertHapticPattern' | 'alertMessage'
>

export type NewTrackerInput = Pick<TrackerDef, 'label' | 'measure'> & Partial<TrackerOptionalInputs>
