import type { FeedTab } from '../domain/feedingButtons.model'
import type { MedCourseView } from '../domain/medCourse.model'
import type { ReactNode } from 'react'
import type { HandoffBrief } from '../agents/handoff'
import type { FeedChipMilk } from '../domain/feedChips.model'
import type { MetricTone } from '../domain/metricTone.model'
import type { NapForecast } from '../domain/analytics.model'
import type { CardId } from '../domain/cardOrder.model'
import type { BabyEvent, DraftEvent } from '../domain/events'
import type { GrowthTile } from '../domain/growth'
import type { LogGap } from '../domain/logReminder'
import type { Outlook } from '../domain/outlook.model'
import type { Schedule } from '../domain/schedule'
import type { CoParentDuplicate } from '../domain/duplicateEvents.model'
import type { DueRow } from '../state/trackerScheduleCard.model'
import type { SleepIssue } from '../domain/sleepIssues'
import type { StoredInsight } from '../domain/store'
import type { TodayCardRow } from '../domain/todayCards.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackerTimerMap } from '../domain/trackerTimers.model'
import type { DaySummary, SleepSession } from '../domain/summary'
import type { Checkup } from '../knowledge/checkups'
import type { SpeechControl } from './speech.model'
import type { Unit } from './time'

type QuickKind = 'feed' | 'breast' | 'diaper' | 'med' | 'activity' | 'pump' | 'note' | 'solids'

export interface TodayProps {
  on: (feature: string) => boolean
  baby: string
  now: number
  schedule: Schedule
  unit: Unit
  /** The daily sleep goal in hours; the parent sets it. */
  sleepGoalHours: number
  /** Where the goal came from, e.g. "Set by age, typical 14 to 17 h for this age". */
  sleepGoalNote?: string
  tummyGoalMin?: number
  /** Problems found in the sleep log. */
  sleepIssues: SleepIssue[]
  /** Matching entries logged by two different caregivers within the duplicate window. */
  duplicateWarnings?: readonly CoParentDuplicate[]
  onReviewSleep: () => void
  current?: SleepSession
  asleep: boolean
  lastDone?: SleepSession
  day: DaySummary
  forecast?: NapForecast
  /** A set window applies but the day and night hours rule it out for this wake-up. */
  napDropped?: boolean
  outlook: Outlook
  /** Set when nothing was logged for longer than the parent's reminder allows. */
  logGap?: LogGap
  /** Set from 4 to under 7 months (SQLite settings) until solids are first logged. */
  solidsTip?: SolidsTip
  /** Scheduled tracker times that are due, missed or next; the card is hidden while this is empty or unset. */
  scheduledRows?: readonly DueRow[]
  /** Missed times the scheduled card's cap leaves out. */
  scheduledMoreMissed?: number
  onSkipScheduled?: (key: string) => void
  checkup?: Checkup & { around: number }
  /** Set while the home-screen widget is not placed and the offer was not dismissed (Android only). */
  widgetPrompt?: boolean
  canPinWidget?: boolean
  onDismissWidgetPrompt?: () => void
  lastFeed?: BabyEvent
  /** Milk of the latest feed that names one (solids skipped); the default for the one-tap bottle chips. */
  lastMilk?: 'formula' | 'breastmilk'
  lastDiaper?: BabyEvent
  lastMed?: BabyEvent
  lastActivity?: BabyEvent
  lastPump?: BabyEvent
  /** The active child's running prescription courses. */
  courses?: readonly MedCourseView[]
  onCourseDose?: (courseId: string) => void
  onCourseStop?: (courseId: string) => void
  activityTypes?: readonly { id: string; label: string }[]
  brief: HandoffBrief
  text: string
  onText: (t: string) => void
  onSubmitText: () => void
  /** Logs a sentence an assistant filled in through the declarative WebMCP form and says what happened. */
  onAssistantText: (text: string) => Promise<string>
  /** The today_card rows: name, width, the feature switches each needs, and whether it is enabled. */
  cards: readonly TodayCardRow[]
  /** The order of the cards, as the parent left it. */
  order: CardId[]
  onOrder: (order: CardId[]) => void
  onResetOrder: () => void
  speech: SpeechControl
  onToggleSleep: () => void
  onQuick: (k: QuickKind) => void
  /** The Log tabs Last Feed offers, in order; both when left out. */
  feedTabs?: readonly FeedTab[]
  /** Opens Profile > Dashboard cards. */
  onDashboardSettings?: () => void
  bottleAmounts?: readonly string[]
  /** Which milk the Feed card's quick amounts start on. */
  feedMilk?: FeedChipMilk
  /** False hides the milk switch button on the Feed card. */
  feedMilkButton?: boolean
  onQuickLog?: (draft: DraftEvent) => void
  unseenWhatsNewCount?: number
  onOpenWhatsNew?: () => void
  onDismissWhatsNew?: () => void
  onFullStats: () => void
  onGrowth: () => void
  onVaccines: () => void
  /** The most recent vaccination recorded, if any. */
  lastVaccine?: Extract<BabyEvent, { kind: 'vaccine' }>
  /** The latest weight, length and head size, read-only. */
  growth: GrowthTile[]
  /** Notes the assistant wrote; shown newest first. */
  insights: StoredInsight[]
  onDismissInsight: (id: string) => void
  onShareHandoff: () => void
  onSharePlan?: () => void
  onAsk: (prompt?: string) => void
  trackers?: readonly TrackerDef[]
  trackerTimers?: TrackerTimerMap
  activeChildId?: string
  onStartTrackerTimer?: (trackerId: string) => void
  onStopTrackerTimer?: (tracker: TrackerDef) => void
  onCancelTrackerTimer?: (trackerId: string) => void
  events?: readonly BabyEvent[]
  onOpenActivity?: () => void
  /** Opens the Log form with this tracker chosen. */
  onLogReading?: (trackerId: string) => void
}

export type SayItProps = Pick<TodayProps, 'text' | 'onText' | 'onSubmitText' | 'onAssistantText' | 'speech'>
export type LogGapCardProps = Pick<TodayProps, 'baby' | 'now' | 'onQuick'> & { gap: LogGap }
/** The age advice to show on the solids tip, when there is any. */
interface SolidsTip {
  readonly advice?: string
}
/** The Today scheduled card: its rows and how many missed times are not listed. */
export interface ScheduledCardProps {
  readonly rows: readonly DueRow[]
  readonly moreMissed: number
  /** Marks a missed or due time as deliberately skipped; no button when unset. */
  readonly onSkip?: (key: string) => void
}

export type CourseCardProps = Pick<TodayProps, 'courses' | 'onCourseDose' | 'onCourseStop'>
export type SolidsTipCardProps = Pick<TodayProps, 'baby' | 'onQuick'> & { tip: SolidsTip }
export type NextNapProps = Pick<TodayProps, 'baby' | 'forecast' | 'napDropped' | 'now'>
export type SleepIssuesProps = Pick<TodayProps, 'sleepIssues' | 'onReviewSleep'>
export type GrowthCardProps = Pick<TodayProps, 'growth' | 'onGrowth'>
export type VaccineCardProps = Pick<TodayProps, 'lastVaccine' | 'onVaccines'>
export type TotalsCardProps = Pick<
  TodayProps,
  'on' | 'day' | 'unit' | 'sleepGoalHours' | 'sleepGoalNote' | 'tummyGoalMin' | 'now' | 'schedule' | 'onFullStats'
>
export type ComingUpProps = Pick<TodayProps, 'on' | 'baby' | 'now' | 'schedule' | 'outlook' | 'checkup' | 'onAsk' | 'onSharePlan'>
export type TrackersCardProps = Pick<
  TodayProps,
  'now' | 'schedule' | 'trackers' | 'trackerTimers' | 'activeChildId' | 'onStartTrackerTimer' | 'onStopTrackerTimer' | 'onCancelTrackerTimer' | 'events' | 'onQuickLog' | 'onOpenActivity' | 'onLogReading'
>
export type TemperatureRowProps = Pick<TrackersCardProps, 'events' | 'now' | 'onLogReading'> & { t: TrackerDef }
/** One pinned tracker and the card it sits on; `elapsed` is how much of the day has passed, 0 to 1. */
export interface PinnedRowProps {
  t: TrackerDef
  card: TrackersCardProps
  elapsed: number
}
export type HandoffCardProps = Pick<TodayProps, 'on' | 'brief' | 'onShareHandoff' | 'onAsk'>

/** The colour of a card's logo; each is a `.round-icon` class. */
type CardTone = 'feed' | 'diaper' | 'sleep' | 'lilac' | 'oat' | 'sage'

/** A button at the foot of a card. */
export interface CardAction {
  label: string
  /** The accessible name, when the visible label repeats on another card; it starts with that label. */
  name?: string
  icon?: ReactNode
  onClick: () => void
}

/** The card a Sleep or Wake button sits on, as said in its accessible name. */

/** The shell every Today card shares. */
export interface TodayCardProps {
  tone: CardTone
  icon: ReactNode
  title: string
  badge?: ReactNode
  className?: string
  /** The parent's look for this section, from `useSection`. */
  section?: Record<string, unknown>
  role?: 'alert'
  /** Names the card when the title alone would not. */
  label?: string
  /** Read out politely when the card appears or changes. */
  live?: boolean
  children?: ReactNode
  /** `false` stands for an action that is switched off. */
  actions?: readonly (CardAction | false)[]
}

/** The big line and the small line under it on a "Last ..." card. */
export interface LastText {
  value: string
  detail: string
}

export type LastCardKey = 'feed' | 'diaper' | 'sleep' | 'med' | 'activity' | 'pump'

export const LAST_CARD_KEYS: readonly LastCardKey[] = ['feed', 'diaper', 'sleep', 'med', 'activity', 'pump']

export interface ConfiguredLastCardProps {
  id: LastCardKey
  today: TodayProps
}

export interface LastCardSpec {
  tone: 'feed' | 'diaper' | 'sleep' | 'med' | 'sage'
  title: string
  icon: (p: TodayProps) => ReactNode
  badge: (p: TodayProps) => ReactNode
  text: (p: TodayProps) => LastText
  valueTone?: (p: TodayProps) => MetricTone
  actions: (p: TodayProps) => readonly CardAction[]
  extra?: (p: TodayProps) => ReactNode
}

export interface TotalTileProps {
  icon: ReactNode
  label: string
  children: ReactNode
}

export interface BadgeText {
  tone: 'lilac' | 'sage' | 'oat'
  text: string
}

interface PredictedNapProps {
  /** Minutes to the predicted nap, negative once it has passed. */
  left: number
  nextNapAt: number
  sleepKind?: 'nap' | 'bedtime'
}

/** What the Sleep card has to say about the next nap. */
export type NapView =
  | { kind: 'learning' }
  | { kind: 'held' }
  | { kind: 'overdue'; awakeSince: number; wakeWindowMin: number }
  | (PredictedNapProps & { kind: 'predicted' })

export interface InsightRowProps {
  title: ReactNode
  /** The time range or date shown beside the title. */
  when: string
  note: string
  advice: string
  open: boolean
  onToggle: () => void
}

export interface AddWidgetProps {
  canPin: boolean
  onDismiss: () => void
}
