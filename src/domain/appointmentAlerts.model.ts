import type { NapAlert } from './notifications.model.js'

type VisitAlertText = Pick<NapAlert, 'title' | 'body'>

/** The words of one visit's three alerts. */
export interface VisitAlertTexts {
  dayBefore: VisitAlertText
  soon: VisitAlertText
  leave: VisitAlertText
}

export interface VisitAlertContext {
  baby: string
  now: number
  /** What the baby's rhythm says about the slot: times only, never a name or title. */
  clash: string | undefined
  lastFeed: number | undefined
}
