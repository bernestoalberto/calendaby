import type { SleepPhase } from '../domain/sleepWhen'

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
