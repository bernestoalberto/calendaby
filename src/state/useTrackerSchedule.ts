import { useCallback, useMemo, useReducer } from 'react'
import { TRACKER_SCHEDULE_SKIPPED_KEY } from '../domain/trackerSchedule'
import { MS_PER_MINUTE } from '../domain/trackerScheduleMatch'
import { parseSkippedLedger } from '../domain/trackerSkipped'
import { dueCardRows } from './trackerScheduleCard'
import { buildTrackerScheduleView, configFromSettingKey, createSkipQueue, scheduleSettingKey } from './trackerScheduleView'
import type { TrackerScheduleSource, UseTrackerSchedule } from './trackerScheduleView.model'

/**
 * The scheduled tracker times for the active child, recomputed when the minute, the trackers, the events or the stored
 * config and skipped list change. Times are minute-granular, so the status follows the clock by the minute (App's tick
 * only has to land inside it); the skipped list and config are read from the settings cache each render, so a restore
 * or reload shows at once. No timer and no listeners.
 */
export function useTrackerSchedule({ port, trackers, events, childId, now }: TrackerScheduleSource): UseTrackerSchedule {
  const settingKey = scheduleSettingKey(port.read)
  const config = useMemo(() => configFromSettingKey(settingKey), [settingKey])
  const skippedRaw = port.read(TRACKER_SCHEDULE_SKIPPED_KEY)
  const { skippedLedgerSize } = config
  const skipped = useMemo(() => parseSkippedLedger(skippedRaw, skippedLedgerSize), [skippedRaw, skippedLedgerSize])
  const minute = Math.floor(now / MS_PER_MINUTE) * MS_PER_MINUTE
  // One queue per port, so skips never run in parallel whatever the config does.
  const queue = useMemo(() => createSkipQueue(port), [port])
  const [, rerender] = useReducer((n: number) => n + 1, 0)

  const card = useMemo(
    () => dueCardRows(buildTrackerScheduleView({ trackers, events, childId, now: minute, config, skipped }), trackers),
    [trackers, events, childId, minute, config, skipped],
  )

  // The settings cache holds the stored list once the write lands, so a re-render reads it; no state can go stale.
  const skip = useCallback(
    async (key: string) => {
      await queue(key)
      rerender()
    },
    [queue],
  )
  return useMemo(() => ({ card, skip }), [card, skip])
}
