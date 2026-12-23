export type AppGuideTopic =
  | 'today'
  | 'logging'
  | 'timeline'
  | 'activity'
  | 'calendar'
  | 'growth-vaccines'
  | 'sharing'
  | 'reminders-appearance'
  | 'gemini'

export interface AppGuideEntry {
  readonly topic: AppGuideTopic
  readonly title: string
  readonly where: string
  readonly steps: readonly string[]
}
