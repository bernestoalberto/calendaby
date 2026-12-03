import type { SqliteEventStore } from '../domain/store'
import type { WidgetStatus } from '../domain/widgetPrompt.model'

export interface WidgetPromptView {
  show: boolean
  canPin: boolean
}

export type WidgetPromptStore = Pick<SqliteEventStore, 'getSetting'>

export type WidgetDismissStore = Pick<SqliteEventStore, 'setSetting'>

/** The stored dismissal once read; wrapped so "read, nothing stored" differs from "not read yet". */
export interface WidgetDismissalRead {
  dismissed: string | undefined
}

export interface WidgetSectionBodyProps {
  status: WidgetStatus | undefined
}
