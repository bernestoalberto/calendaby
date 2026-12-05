import type { Appointment } from '../domain/appointments'
import type { InsightCard } from '../domain/insights'
import type { TimingConfig } from '../domain/timingConfig.model'
import type { NotificationAccess } from '../notifications.model'

export type AppointmentAnnounceInput = {
  readonly loaded: boolean
  readonly seen: ReadonlySet<string> | undefined
  readonly list: readonly Appointment[]
  readonly announce: boolean
  readonly reminders: boolean
  readonly access: NotificationAccess
  readonly baby: string
}

export type AppointmentAnnounceResult = {
  readonly nextSeen: Set<string>
  readonly notification: { title: string; body: string } | undefined
}

export type InsightsGateInput = {
  readonly loaded: boolean
  readonly busy: boolean
  readonly enabled: boolean
  readonly online: boolean
  readonly hasBirth: boolean
  readonly signature: string
  readonly lastSignature: string | undefined
  readonly lastRun: number | undefined
  readonly now: number
  readonly timing?: Pick<TimingConfig, 'insightsMinGapHours' | 'insightsDailyHours'>
}

export type InsightsAnnounceInput = {
  readonly cards: readonly InsightCard[]
  readonly reminders: boolean
  readonly access: NotificationAccess
  readonly featureOn: boolean
  readonly baby: string
}
