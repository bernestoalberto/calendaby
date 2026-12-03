/** A field's typing, tied to the saved value it started from. */
export interface DraftState {
  base: string
  draft: string
}

export interface NameBlur {
  state: DraftState
  /** Present only when the name must be written. */
  save?: string
}

export interface HoursMessage {
  text: string
  /** True when typing caused it, so it should be announced. */
  typed: boolean
}
