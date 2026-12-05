import type { MeasureType, TrackerField, TrackerState } from './trackerSync.model.js'

export interface TrackerDef {
  readonly id: string
  readonly label: string
  readonly measure: MeasureType
  readonly unit: string
  readonly icon: string
  readonly color: string
  readonly quick: readonly number[]
  readonly goal: number | null
  readonly state: TrackerState
  readonly pinned: boolean
  readonly sort: number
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
  readonly state: string
  readonly pinned: number
  readonly sort: number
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

export interface NewTrackerInput {
  readonly label: string
  readonly measure: MeasureType
  readonly unit?: string
  readonly icon?: string
  readonly color?: string
  readonly quick?: readonly number[]
  readonly goal?: number | null
}

export interface TrackerSyncRow {
  readonly trackerId: string
  readonly field: TrackerField
  readonly value: string
  readonly dirty: number
  readonly fill: number
}
