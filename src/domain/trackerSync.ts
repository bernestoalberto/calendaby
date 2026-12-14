import { z } from 'zod'
import { isValidTrackerScheduleString } from './trackerSchedule.js'
import { ALERT_HAPTICS, ALERT_VIBRATIONS, MEASURE_TYPES, TRACKER_FIELDS, TRACKER_STATES, type TrackerField } from './trackerSync.model.js'

export const MAX_HOUSEHOLD_TRACKERS = 30
export const MAX_TRACKER_CHANGES = 500

const TrackerId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/)
const QuickArray = z.array(z.number().positive()).max(8)

function validQuick(raw: string): boolean {
  if (raw === '') return true
  try {
    return QuickArray.safeParse(JSON.parse(raw)).success
  } catch {
    return false
  }
}

function validHapticPattern(raw: string): boolean {
  if (raw === '') return true
  const parts = raw.split(',').map((s) => s.trim())
  return parts.length <= 10 && parts.every((p) => /^[1-9]\d{1,3}$/.test(p) && Number(p) >= 10 && Number(p) <= 2000)
}

const VALID_FIELD_VALUE: Record<TrackerField, (v: string) => boolean> = {
  label: (v) => v.trim().length >= 1 && v.trim().length <= 30,
  measure: (v) => (MEASURE_TYPES as readonly string[]).includes(v),
  unit: (v) => v.length <= 16,
  icon: (v) => /^[a-z0-9-]{1,24}$/.test(v),
  color: (v) => v === '' || /^#[0-9a-fA-F]{6}$/.test(v) || /^[a-z0-9-]{1,24}$/.test(v),
  quick: validQuick,
  goal: (v) => v === '' || (/^[1-9]\d{0,4}$/.test(v) && Number(v) > 0),
  alertMin: (v) => v === '' || (/^[1-9]\d{0,3}$/.test(v) && Number(v) <= 1440),
  alertRepeat: (v) => v === '' || v === '1' || v === '0',
  alertVibrate: (v) => v === '' || (ALERT_VIBRATIONS as readonly string[]).includes(v),
  alertHaptic: (v) => v === '' || (ALERT_HAPTICS as readonly string[]).includes(v),
  alertHapticPattern: validHapticPattern,
  alertMessage: (v) => v.length <= 120,
  state: (v) => (TRACKER_STATES as readonly string[]).includes(v),
  sort: (v) => /^\d{1,4}$/.test(v),
  schedule: (v) => v === '' || isValidTrackerScheduleString(v),
}

export const TrackerFieldChange = z
  .object({
    trackerId: TrackerId,
    field: z.enum(TRACKER_FIELDS),
    value: z.string().max(200),
    fill: z.boolean().optional(),
  })
  .refine((c) => VALID_FIELD_VALUE[c.field](c.value), { message: 'Invalid tracker field value' })

export type TrackerFieldChange = z.infer<typeof TrackerFieldChange>
