/** One notification as the tests read it back from the mocked `LocalNotifications.schedule`. */
interface ScheduledNotification {
  readonly id: number
  readonly title: string
  readonly body: string
  readonly extra: unknown
  readonly schedule: { readonly on?: unknown } & Readonly<Record<string, unknown>>
}

/** The argument of one mocked `LocalNotifications.schedule` call. */
export interface SchedulePayload {
  readonly notifications: readonly ScheduledNotification[]
}
