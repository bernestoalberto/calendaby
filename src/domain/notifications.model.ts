/** What an alert is for. Night hours use it to decide which alerts still ring. */
export type AlertKind = 'routine' | 'visit-day-before' | 'visit-soon' | 'visit-leave' | 'reminder' | 'night-briefing' | 'tracker-timer'

/** A wall-clock time an alert rings at again and again: every day, or every week on `weekday`. */
export interface AlertRepeat {
  /** 1 = Sunday .. 7 = Saturday; absent for every day. */
  weekday?: number
  hour: number
  minute: number
}

export interface NapAlert {
  id: number
  /** The next time it rings. A repeating alert keeps ringing after it, at `repeat`. */
  at: number
  title: string
  body: string
  kind: AlertKind
  repeat?: AlertRepeat
}
