import type { BabyEvent, DraftEvent } from '../domain/events'
import type { MeasureText } from '../domain/growth'
import type { SleepPhase } from '../domain/sleepWhen'
import type { Unit } from './time'

export interface EventEdit {
  id: string
  draft: DraftEvent
}

type Feed = Extract<BabyEvent, { kind: 'feed' }>

/** The edit sheet's boxes, as text. Only the ones for the entry's kind are shown and used. */
export interface EditForm {
  /** The unit the amounts were shown in when the form opened; a synced unit change must not reinterpret them. */
  unit: Unit
  note: string
  amount: string
  method: Feed['method']
  side: string
  milk: string
  leftMin: string
  rightMin: string
  contents: Extract<BabyEvent, { kind: 'diaper' }>['contents']
  name: string
  dose: string
  activity: string
  minutes: string
  pumpAmount: string
  pumpSide: string
  growth: MeasureText
  vaccineDose: string
  place: string
  lot: string
  trackMeasure: '' | 'count' | 'number' | 'done'
  trackValue: string
  trackUnit: string
}

/** The other half of a sleep when the edit sheet holds only one of them. */
export interface SleepPartner {
  phase: SleepPhase
  at: number
}

export interface SleepContext {
  partner?: SleepPartner
  /** The entry is the start of the sleep running now. */
  running: boolean
}

/** Where a sleep begins and ends, as far as either is known. */
export interface SleepSpan {
  start?: number
  end?: number
}

export interface SaveButtonProps {
  saving: boolean
  blocked: boolean
  warned: boolean
  onSave: () => void
}
