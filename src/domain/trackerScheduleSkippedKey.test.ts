import { describe, expect, it } from 'vitest'
import { isSharedKey } from './sharedSettings'
import { TRACKER_SCHEDULE_SETTING_KEYS, TRACKER_SCHEDULE_SKIPPED_KEY } from './trackerSchedule'

describe('TRACKER_SCHEDULE_SKIPPED_KEY', () => {
  it('names the phone-local skipped list', () => {
    expect(TRACKER_SCHEDULE_SKIPPED_KEY).toBe('trackerScheduleSkipped')
  })

  it('is never synced', () => {
    expect(isSharedKey(TRACKER_SCHEDULE_SKIPPED_KEY)).toBe(false)
  })

  it('is not one of the seeded config keys, including the cap key', () => {
    expect(Object.values(TRACKER_SCHEDULE_SETTING_KEYS)).not.toContain(TRACKER_SCHEDULE_SKIPPED_KEY)
    expect(TRACKER_SCHEDULE_SKIPPED_KEY).not.toBe(TRACKER_SCHEDULE_SETTING_KEYS.skippedLedgerSize)
  })
})
