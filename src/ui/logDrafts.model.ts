import type { DraftEvent } from '../domain/events'
import type { MeasureText } from '../domain/growth'
import type { LogLimits } from '../domain/timingConfig.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { VaccineType } from '../domain/vaccines'
import type { When } from '../domain/when'
import type { Unit } from './time'

export type LogTab = 'feed' | 'breast' | 'sleep' | 'diaper' | 'med' | 'note' | 'activity' | 'pump' | 'growth' | 'vaccine' | 'solids'

/** The two tabs that share the Breastfeeding card: nursing and pumping. */
export const BREAST_TABS = {
  nursing: 'breast',
  pumping: 'pump',
} as const satisfies Record<string, LogTab>

export type BreastTab = (typeof BREAST_TABS)[keyof typeof BREAST_TABS]

/** What the parent has filled in on the Log screen, apart from the times. */
export interface LogForm {
  tags: string[]
  note: string
  /** The id of a photo attached to a note ('' for none); the picture itself is kept apart. */
  photo: string
  milk: 'breastmilk' | 'formula'
  amount: number | null
  contents: 'wet' | 'dirty' | 'both' | null
  /** Nursing typed in by hand (an earlier session), in minutes per side; '' when not typed. */
  leftMin: string
  rightMin: string
  /** The poop's colour and consistency, from the Quick picks lists; '' when not chosen. */
  stoolColor: string
  stoolTexture: string
  med: string
  dose: string
  activity: string
  minutes: string
  trackValue: string
  pumpAmount: string
  pumpSide: 'left' | 'right' | 'both' | null
  growth: MeasureText
  vaccine: string
  vaccineDose: number | null
  place: string
  lot: string
}

export interface LogContext {
  unit: Unit
  /** When it happened; undefined while the typed time cannot be read. */
  at: number | undefined
  /** The nursing stopwatch's feed, when it has run. */
  nursing: DraftEvent | undefined
  /** The past sleep being added. */
  fellAt: number | undefined
  wokeAt: number | undefined
  now: number
  vaccineTypes: VaccineType[]
  trackers?: TrackerDef[]
  /** The longest nursing, pump and activity entries, read from the database. */
  limits: LogLimits
}

/** Turns a filled-in form into the entry Save writes, or undefined while there is nothing to save. */
export type Build = (form: LogForm, at: number, context: LogContext) => DraftEvent | undefined

/** The times as the parent chose them. */
export interface ChosenTimes {
  when: When | null
  fell: When | null
  woke: When | null
}
