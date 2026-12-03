import type { ReactNode } from 'react'
import type { HandoffBrief } from '../agents/handoff'
import type { NapForecast } from '../domain/analytics'
import type { CardId } from '../domain/cardOrder'
import type { BabyEvent } from '../domain/events'
import type { GrowthTile } from '../domain/growth'
import type { LogGap } from '../domain/logReminder'
import type { Outlook } from '../domain/outlook'
import type { SleepIssue } from '../domain/sleepIssues'
import type { StoredInsight } from '../domain/store'
import type { DaySummary, SleepSession } from '../domain/summary'
import type { Checkup } from '../knowledge/checkups'
import type { SpeechControl } from './speech.model'
import type { Unit } from './time'

type QuickKind = 'feed' | 'breast' | 'diaper' | 'med' | 'note' | 'pump' | 'activity'

export interface TodayProps {
  on: (feature: string) => boolean
  baby: string
  now: number
  unit: Unit
  /** The daily sleep goal in hours; the parent sets it. */
  sleepGoalHours: number
  /** Where the goal came from, e.g. "Set by age, typical 14 to 17 h for this age". */
  sleepGoalNote?: string
  /** Problems found in the sleep log. */
  sleepIssues: SleepIssue[]
  onReviewSleep: () => void
  current?: SleepSession
  asleep: boolean
  lastDone?: SleepSession
  day: DaySummary
  forecast?: NapForecast
  outlook: Outlook
  /** Set when nothing was logged for longer than the parent's reminder allows. */
  logGap?: LogGap
  checkup?: Checkup & { around: number }
  lastFeed?: BabyEvent
  lastDiaper?: BabyEvent
  lastMed?: BabyEvent
  brief: HandoffBrief
  text: string
  onText: (t: string) => void
  onSubmitText: () => void
  /** Logs a sentence an assistant filled in through the declarative WebMCP form and says what happened. */
  onAssistantText: (text: string) => Promise<string>
  /** The order of the cards, as the parent left it. */
  order: CardId[]
  onOrder: (order: CardId[]) => void
  onResetOrder: () => void
  speech: SpeechControl
  onToggleSleep: () => void
  onQuick: (k: QuickKind) => void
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
  onAsk: (prompt?: string) => void
}

export type SayItProps = Pick<TodayProps, 'text' | 'onText' | 'onSubmitText' | 'onAssistantText' | 'speech'>
export type QuickCardProps = Pick<TodayProps, 'on' | 'asleep' | 'onQuick' | 'onToggleSleep'>
export type LogGapCardProps = Pick<TodayProps, 'baby' | 'now' | 'onQuick'> & { gap: LogGap }
export type FeedCardProps = Pick<TodayProps, 'lastFeed' | 'unit' | 'now'>
export type DiaperCardProps = Pick<TodayProps, 'lastDiaper' | 'unit' | 'now'>
export type SleepCardProps = Pick<TodayProps, 'asleep' | 'current' | 'lastDone' | 'now'>
export type MedCardProps = Pick<TodayProps, 'lastMed' | 'unit' | 'now'>
export type NapCardProps = Pick<TodayProps, 'asleep' | 'baby' | 'current' | 'forecast' | 'now'>
export type SleepIssuesProps = Pick<TodayProps, 'sleepIssues' | 'onReviewSleep'>
export type GrowthCardProps = Pick<TodayProps, 'growth' | 'onGrowth'>
export type VaccineCardProps = Pick<TodayProps, 'lastVaccine' | 'onVaccines'>
export type TotalsCardProps = Pick<TodayProps, 'on' | 'day' | 'unit' | 'sleepGoalHours' | 'sleepGoalNote' | 'onFullStats'>
export type ComingUpProps = Pick<TodayProps, 'on' | 'baby' | 'now' | 'outlook' | 'checkup' | 'onAsk'>
export type HandoffCardProps = Pick<TodayProps, 'on' | 'brief' | 'onShareHandoff' | 'onAsk'>

export interface QuickRowProps {
  children: ReactNode
}

export interface QuickButtonProps {
  className: string
  icon: ReactNode
  label: string
  onClick: () => void
}

/** Whether the quick row has options hidden to either side. */
export interface ScrollEdges {
  prev: boolean
  next: boolean
}

/** The big line and the small line under it on a "Last ..." card. */
export interface LastText {
  value: string
  detail: string
}

export interface LastCardProps extends LastText {
  icon: ReactNode
  tone: 'feed' | 'diaper' | 'sleep' | 'med'
  badge: ReactNode
  label: string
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

export interface PredictedNapProps {
  /** Minutes to the predicted nap, negative once it has passed. */
  left: number
  /** How far through the wake window the baby is, 0 to 1. */
  progress: number
  nextNapAt: number
  awakeSince: number
  wakeWindowMin: number
}

/** What the nap card has to say. */
export type NapView =
  | { kind: 'sleeping'; since: number; wakeWindowMin?: number }
  | { kind: 'learning' }
  | { kind: 'overdue'; awakeSince: number; wakeWindowMin: number }
  | (PredictedNapProps & { kind: 'predicted' })

export interface NapShellProps {
  icon: ReactNode
  title: string
  badge: ReactNode
  children: ReactNode
}

export interface InsightRowProps {
  title: ReactNode
  /** The time range or date shown beside the title. */
  when: string
  note: string
  advice: string
  open: boolean
  onToggle: () => void
}
