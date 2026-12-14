import { useCallback, useMemo, useState } from 'react'
import { dueCardRows } from './trackerScheduleCard'
import { buildTrackerScheduleView, configFromSettingKey, createSkipQueue, readSkipped, scheduleSettingKey } from './trackerScheduleView'
import type { TrackerScheduleSource, UseTrackerSchedule } from './trackerScheduleView.model'

/**
 * The scheduled tracker times for the active child, recomputed whenever App's `now`, the trackers, the events or the
 * stored config change. No timer and no listeners: App's tick drives it, so a status can lag its boundary by one tick.
 */
export function useTrackerSchedule({ port, trackers, events, childId, now }: TrackerScheduleSource): UseTrackerSchedule {
  const settingKey = scheduleSettingKey(port.read)
  const config = useMemo(() => configFromSettingKey(settingKey), [settingKey])
  const [skipped, setSkipped] = useState(() => readSkipped(port.read, config))
  const queue = useMemo(() => createSkipQueue(port, config), [port, config])

  const card = useMemo(
    () => dueCardRows(buildTrackerScheduleView({ trackers, events, childId, now, config, skipped }), trackers),
    [trackers, events, childId, now, config, skipped],
  )

  const skip = useCallback(async (key: string) => setSkipped(await queue(key)), [queue])
  return useMemo(() => ({ card, skip }), [card, skip])
}
