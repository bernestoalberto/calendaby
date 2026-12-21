import { isBreastTab, type LogTab } from './logDrafts'
import type { LogTimerKind } from '../domain/logTimers.model'

/** True when the Log tab moved, by a tab press, a widget or a screen link. */
export function tabChanged(seen: LogTab, tab: LogTab): boolean {
  return seen !== tab
}

/** True when moving between these tabs keeps what was typed: Nursing and Pumping are one Breastfeeding card. */
export function keepsForm(seen: LogTab, tab: LogTab): boolean {
  return isBreastTab(seen) && isBreastTab(tab)
}

/** The tabs with a stopwatch of their own; saving the entry ends it. */
const TIMER_OF_TAB: Partial<Record<LogTab, LogTimerKind>> = { pump: 'pump', activity: 'activity' }

/** Saving a pump or activity entry cancels its still-running stopwatch, so it never counts on into the next day. */
export function stopSavedLogTimer(tab: LogTab, running: Partial<Record<LogTimerKind, number>>, cancel: (kind: LogTimerKind, action: 'cancel') => void): void {
  const kind = TIMER_OF_TAB[tab]
  if (kind !== undefined && running[kind] !== undefined) cancel(kind, 'cancel')
}
