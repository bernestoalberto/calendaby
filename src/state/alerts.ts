import { appointmentAlerts } from '../domain/appointmentAlerts'
import type { Appointment } from '../domain/appointments'
import type { BabyEvent } from '../domain/events'
import { logGap, type LogGapSetting } from '../domain/logReminder'
import { briefingAlert, logGapAlert, smartAlerts, type NapAlert } from '../domain/notifications'
import type { Schedule } from '../domain/schedule'
import type { NotificationAccess } from '../notifications.model'
import { filterScheduledAlerts } from './alertPolicy'

export type ScheduledAlertsInput = {
  readonly reminders: boolean
  readonly notifAccess: NotificationAccess
  readonly baby: string
  readonly events: BabyEvent[]
  readonly appointments: Appointment[]
  readonly at: number
  readonly schedule: Schedule
  readonly on: (featureId: string) => boolean
  readonly briefingTime: string
  readonly tonight: Parameters<typeof briefingAlert>[2]
  readonly logGapSetting: LogGapSetting
}

/** Computes the scheduled notification list when reminders are enabled and permission is granted. */
export function buildScheduledAlerts(input: ScheduledAlertsInput): NapAlert[] {
  const active = input.reminders && input.notifAccess === 'granted'
  if (!active) return []
  const raw = [
    ...smartAlerts(input.baby, input.events, input.at, input.schedule, input.on),
    ...(input.on('alertBriefing') ? [briefingAlert(input.baby, input.briefingTime, input.tonight, input.at)] : []),
    ...(input.on('alertNoLogs') ? logGapAlert(input.baby, logGap(input.events, input.logGapSetting, input.at, input.schedule), input.at) : []),
    ...appointmentAlerts(input.baby, input.appointments, input.events, input.at, input.schedule),
  ]
  return filterScheduledAlerts(raw, input.at, input.schedule)
}
