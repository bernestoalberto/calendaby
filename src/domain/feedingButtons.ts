import type { LogTab } from '../ui/logDrafts.model.js'
import type { BabyEvent } from './events.js'
import type { FeedTab, FeedingSwitches, FeedingTimers } from './feedingButtons.model.js'
import type { LogTimerKind } from './logTimers.model.js'
import type { NursingTimer } from './nursing.js'
import { lastMilkFeedMethod } from './solids.js'

/** A method that is switched off still shows while its stopwatch holds something unsaved. */
export function feedingShown(on: FeedingSwitches, timers: FeedingTimers): FeedingSwitches {
  return { nursing: on.nursing || timers.nursing !== undefined, pumping: on.pumping || timers.pumping !== undefined }
}

/** The same Log tab, or the nearest one still shown when it has been switched off. */
export function allowedLogTab(tab: LogTab, shown: FeedingSwitches): LogTab {
  if (tab === 'breast' && !shown.nursing) return shown.pumping ? 'pump' : 'feed'
  if (tab === 'pump' && !shown.pumping) return shown.nursing ? 'breast' : 'feed'
  return tab
}

/** The tab of the stopwatch started last, or undefined when none is running. */
function runningTab({ nursing, pumping }: FeedingTimers): LogTab | undefined {
  if (nursing === undefined && pumping === undefined) return undefined
  return (nursing ?? 0) >= (pumping ?? 0) ? 'breast' : 'pump'
}

/** True when the newest of the nursing feeds and pumps is a pump. */
function pumpedLast(events: readonly BabyEvent[]): boolean {
  const last = events.findLast((e) => e.kind === 'pump' || (e.kind === 'feed' && e.method === 'breast'))
  return last?.kind === 'pump'
}

/** What the Breastfeeding tab opens on: a running stopwatch, else whichever of nursing and pumping came last. */
export function breastfeedingTab(events: readonly BabyEvent[], shown: FeedingSwitches, timers: FeedingTimers): LogTab {
  return allowedLogTab(runningTab(timers) ?? (pumpedLast(events) ? 'pump' : 'breast'), shown)
}

/** Where Log starts when the app opens: a running stopwatch, else the way of the last milk feed. */
export function startingLogTab(events: readonly BabyEvent[], shown: FeedingSwitches, timers: FeedingTimers): LogTab {
  const followed = lastMilkFeedMethod(events) === 'breast' && shown.nursing ? 'breast' : 'feed'
  return runningTab(timers) ?? followed
}

/** The Log tabs the Last Feed card offers, the way of the last milk feed first. */
export function feedButtons(events: readonly BabyEvent[], nursingOn: boolean): FeedTab[] {
  if (!nursingOn) return ['feed']
  return lastMilkFeedMethod(events) === 'breast' ? ['breast', 'feed'] : ['feed', 'breast']
}

/** The unsaved stopwatches, from the nursing timer and the Log screen's own. */
export function feedingTimers(nursing: NursingTimer, log: Partial<Record<LogTimerKind, number>>): FeedingTimers {
  return { nursing: nursing.startedAt, pumping: log.pump }
}
