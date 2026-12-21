import { describe, expect, it } from 'vitest'
import { NodeSqlDriver } from '../db/node-driver.test-util'
import { SEEDS } from './seeds'
import { SqliteEventStore } from './store'
import { DEFAULT_TIMING_CONFIG, parseTimingConfig } from './timingConfig'

describe('parseTimingConfig', () => {
  it('returns DEFAULT_TIMING_CONFIG when settings are absent or unreadable', () => {
    expect(parseTimingConfig(() => undefined)).toEqual(DEFAULT_TIMING_CONFIG)
    expect(DEFAULT_TIMING_CONFIG.calendarMarginMin).toBe(20)
    expect(parseTimingConfig(() => 'abc')).toEqual(DEFAULT_TIMING_CONFIG)
    expect(parseTimingConfig(() => '1.5')).toEqual(DEFAULT_TIMING_CONFIG)
  })

  it('accepts values within each key bounds and rejects out-of-range values', () => {
    const valid = parseTimingConfig((key) =>
      ({
        duplicateWindowSec: '3600',
        napWindDownMin: '60',
        visitLeaveLeadMin: '180',
        calendarMarginMin: '120',
        predictionLookbackDays: '14',
        predictionMinSamples: '10',
        insightsMinGapHours: '24',
        insightsDailyHours: '168',
      })[key],
    )
    expect(valid).toEqual({
      duplicateWindowSec: 3600,
      napWindDownMin: 60,
      visitLeaveLeadMin: 180,
      calendarMarginMin: 120,
      predictionLookbackDays: 14,
      predictionMinSamples: 10,
      insightsMinGapHours: 24,
      insightsDailyHours: 168,
      sleepMaxDayHours: 20,
      sleepCheckNapMinHours: 2,
      sleepCheckNapMaxHours: 4,
      sleepCheckNapDefaultHours: 3,
      sleepCheckNightHours: 12,
      bedtimeWindowMin: 300,
      activityRecentCount: 8,
      activityHistoryDays: 7,
      wakeWindowMaxHours: 8,
      recentLookbackDays: 3,
      nursingMaxMin: 240,
      pumpMaxMin: 240,
      activityMaxMin: 600,
    })

    const tooLow = parseTimingConfig((key) =>
      ({
        duplicateWindowSec: '0',
        napWindDownMin: '4',
        visitLeaveLeadMin: '4',
        calendarMarginMin: '4',
        predictionLookbackDays: '2',
        predictionMinSamples: '1',
        insightsMinGapHours: '0',
        insightsDailyHours: '11',
      })[key],
    )
    expect(tooLow).toEqual(DEFAULT_TIMING_CONFIG)

    const tooHigh = parseTimingConfig((key) =>
      ({
        duplicateWindowSec: '3601',
        napWindDownMin: '61',
        visitLeaveLeadMin: '181',
        calendarMarginMin: '121',
        predictionLookbackDays: '15',
        predictionMinSamples: '11',
        insightsMinGapHours: '25',
        insightsDailyHours: '169',
      })[key],
    )
    expect(tooHigh).toEqual(DEFAULT_TIMING_CONFIG)
  })

  it('falls back both insight gaps to defaults if daily hours is less than min gap hours', () => {
    const res = parseTimingConfig((key) => ({ insightsMinGapHours: '20', insightsDailyHours: '12' })[key])
    expect(res.insightsMinGapHours).toBe(DEFAULT_TIMING_CONFIG.insightsMinGapHours)
    expect(res.insightsDailyHours).toBe(DEFAULT_TIMING_CONFIG.insightsDailyHours)
  })
})

describe('calendarMargin-v2 seed', () => {
  it('updates stored 30 to 20 on existing installs without overwriting a custom margin', async () => {
    const db = new NodeSqlDriver()
    await SqliteEventStore.open(db, undefined, undefined, SEEDS.filter((s) => s.id !== 'calendarMargin-v2'))
    expect((await db.query<{ value: string }>("SELECT value FROM settings WHERE key = 'calendarMarginMin'"))[0]?.value).toBe('30')

    const updated = await SqliteEventStore.open(db)
    expect(updated.setting('calendarMarginMin')).toBe('20')

    // A parent who chose a custom margin (e.g. 45) keeps it even if calendarMargin-v2 runs after.
    const customDb = new NodeSqlDriver()
    await SqliteEventStore.open(customDb, undefined, undefined, SEEDS.filter((s) => s.id !== 'calendarMargin-v2'))
    await customDb.exec("UPDATE settings SET value = '45' WHERE key = 'calendarMarginMin'")
    const kept = await SqliteEventStore.open(customDb)
    expect(kept.setting('calendarMarginMin')).toBe('45')
  })
})

describe('log entry limits', () => {
  it('reads the stored nursing, pump and activity limits and never lets them pass the event schema', () => {
    const stored: Record<string, string> = { nursingMaxMin: '90', pumpMaxMin: '241', activityMaxMin: '600' }
    const config = parseTimingConfig((key) => stored[key])
    expect(config.nursingMaxMin).toBe(90)
    expect(config.pumpMaxMin).toBe(240)
    expect(config.activityMaxMin).toBe(600)
  })
})
