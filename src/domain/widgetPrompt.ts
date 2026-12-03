import type { WidgetStatus, WidgetStatusRead } from './widgetPrompt.model'

/** The local setting that remembers Dismiss, and the value it holds. */
export const WIDGET_DISMISSED_KEY = 'widgetPromptDismissed'
export const WIDGET_DISMISSED_VALUE = '1'

export function showWidgetPrompt(status: WidgetStatus | undefined, dismissed: string | undefined): boolean {
  return status !== undefined && !status.placed && dismissed !== WIDGET_DISMISSED_VALUE
}

export function latestWidgetStatus(
  current: WidgetStatusRead,
  seq: number,
  status: WidgetStatus | undefined,
): WidgetStatusRead {
  if (!status || seq <= current.seq) return current
  return { seq, status }
}
