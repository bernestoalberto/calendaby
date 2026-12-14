import type { CSSProperties, ReactNode, Ref } from 'react'
import type { TimelineFilter } from '../domain/choices.model'
import type { ActivityType } from '../domain/activities'
import type { DaySummary } from '../domain/summary'
import type { CoParentDuplicate } from '../domain/duplicateEvents.model'
import type { BabyEvent } from '../domain/events'
import type { Schedule } from '../domain/schedule'
import type { SleepIssue } from '../domain/sleepIssues'
import type { TimingConfig } from '../domain/timingConfig.model'
import type { TrackerColor, TrackerDef } from '../domain/trackerStore.model'
import type { Unit } from './time'

/** What every thread row needs from the Timeline. */
export interface ThreadContext {
  now: number
  schedule: Schedule
  unit: Unit
  baby: string
  caregiver?: string
  caregiverPhoto?: string
  activityTypes: ActivityType[]
  trackers?: TrackerDef[]
  /** The tracker_color palette (id, label, hex); a tracker's dot colour is looked up here by id. */
  trackerColors?: readonly TrackerColor[]
  /** Problems found in the sleep log or co-parent duplicates; the entries they point to are marked. */
  issues: readonly (SleepIssue | CoParentDuplicate)[]
  onDelete: (events: BabyEvent[]) => void
  onEdit: (events: BabyEvent[]) => void
}

/** The Timeline's props: the thread context plus the feature switch. */
export interface TimelineProps extends ThreadContext {
  events: BabyEvent[]
  on: (feature: string) => boolean
  timing?: Pick<TimingConfig, 'wakeWindowMaxHours'>
}

/** The Timeline's filter pills; defined in domain so stored choices are validated against it. */
export type { TimelineFilter } from '../domain/choices.model'

/** One filter pill as the Segmented control takes it. */
export interface FilterOption {
  value: TimelineFilter
  label: ReactNode
}

/** One row of the Timeline thread: a whole sleep, a single entry, or the wake window between two sleeps. */
export type TimelineItem =
  | { type: 'sleep'; at: number; start: number; end?: number; events: BabyEvent[] }
  | { type: 'event'; at: number; event: BabyEvent }
  | { type: 'wake'; at: number; minutes: number }

/** A sleep row of the thread. */
type SleepRow = Extract<TimelineItem, { type: 'sleep' }>

/** Inline style of a 24-hour map label: its fraction of the day, read by `.map-scale span` in CSS. */
export type MapTickStyle = CSSProperties & { '--at': number }

export interface ThreadProps {
  items: TimelineItem[]
  ctx: ThreadContext
}

export interface WakeChipProps {
  minutes: number
}

export interface SleepItemProps {
  item: SleepRow
  ctx: ThreadContext
}

export interface EventItemProps {
  event: BabyEvent
  ctx: ThreadContext
}

export interface BreastSplitProps {
  event: BabyEvent
}

export interface RowButtonProps {
  label: string
  onClick: () => void
}

/** The part of a click event the day picker needs to open the native calendar. */
export interface PickerOpenEvent {
  currentTarget: HTMLInputElement
}

/** What is being typed into the day picker, and the day shown when it was typed. */
export interface DayDraft {
  day: number
  text: string
}

export interface DateNavProps {
  day: number
  today: number
  now: number
  onDay: (day: number) => void
  inputRef: Ref<HTMLInputElement>
}

export interface StatRowProps {
  summary: DaySummary
}

export interface DayMapCardProps {
  map: DayMapMarks
  live: boolean
  asleep: boolean
}

/** Positions on the 24-hour map, as percentages of the day. */
export interface DayMapMarks {
  sleeps: { left: number; width: number; key: number }[]
  feeds: { left: number; key: string }[]
  diapers: { left: number; key: string }[]
  now?: number
}
