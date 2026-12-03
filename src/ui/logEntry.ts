import type { LogTab } from './logDrafts'

/** True when the Log tab moved, by a tab press, a widget or a screen link, so the entry starts fresh. */
export function tabChanged(seen: LogTab, tab: LogTab): boolean {
  return seen !== tab
}
