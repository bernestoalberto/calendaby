import type { TimingConfig } from './timingConfig.model.js'

export const DEFAULT_TIMING_CONFIG: TimingConfig = {
  duplicateWindowSec: 120,
  napWindDownMin: 15,
  visitLeaveLeadMin: 30,
  calendarMarginMin: 20,
  predictionLookbackDays: 7,
  predictionMinSamples: 3,
  insightsMinGapHours: 6,
  insightsDailyHours: 24,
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
}

/** Hard ceilings: the event schema's own limits. The stored settings may lower a limit, never raise it past these. */
const NURSING_MAX_CEILING = 240
const PUMP_MAX_CEILING = 240
const ACTIVITY_MAX_CEILING = 600
const ENTRY_MAX_FLOOR = 1

export function boundedInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  const n = Number(raw)
  return raw !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** Reads timing and prediction thresholds from SQLite `settings`, falling back per key if unreadable or out of range. */
export function parseTimingConfig(read: (key: string) => string | undefined): TimingConfig {
  const minGap = boundedInt(read('insightsMinGapHours'), 1, 24, DEFAULT_TIMING_CONFIG.insightsMinGapHours)
  const daily = boundedInt(read('insightsDailyHours'), 12, 168, DEFAULT_TIMING_CONFIG.insightsDailyHours)
  const validGaps = daily >= minGap

  const napMin = boundedInt(read('sleepCheckNapMinHours'), 1, 6, DEFAULT_TIMING_CONFIG.sleepCheckNapMinHours)
  const napMax = boundedInt(read('sleepCheckNapMaxHours'), 2, 12, DEFAULT_TIMING_CONFIG.sleepCheckNapMaxHours)
  const napDefault = boundedInt(read('sleepCheckNapDefaultHours'), 1, 8, DEFAULT_TIMING_CONFIG.sleepCheckNapDefaultHours)
  const validNapCheck = napMin <= napDefault && napDefault <= napMax

  return {
    duplicateWindowSec: boundedInt(read('duplicateWindowSec'), 1, 3600, DEFAULT_TIMING_CONFIG.duplicateWindowSec),
    napWindDownMin: boundedInt(read('napWindDownMin'), 5, 60, DEFAULT_TIMING_CONFIG.napWindDownMin),
    visitLeaveLeadMin: boundedInt(read('visitLeaveLeadMin'), 5, 180, DEFAULT_TIMING_CONFIG.visitLeaveLeadMin),
    calendarMarginMin: boundedInt(read('calendarMarginMin'), 5, 120, DEFAULT_TIMING_CONFIG.calendarMarginMin),
    predictionLookbackDays: boundedInt(read('predictionLookbackDays'), 3, 14, DEFAULT_TIMING_CONFIG.predictionLookbackDays),
    predictionMinSamples: boundedInt(read('predictionMinSamples'), 2, 10, DEFAULT_TIMING_CONFIG.predictionMinSamples),
    insightsMinGapHours: validGaps ? minGap : DEFAULT_TIMING_CONFIG.insightsMinGapHours,
    insightsDailyHours: validGaps ? daily : DEFAULT_TIMING_CONFIG.insightsDailyHours,
    sleepMaxDayHours: boundedInt(read('sleepMaxDayHours'), 12, 24, DEFAULT_TIMING_CONFIG.sleepMaxDayHours),
    sleepCheckNapMinHours: validNapCheck ? napMin : DEFAULT_TIMING_CONFIG.sleepCheckNapMinHours,
    sleepCheckNapMaxHours: validNapCheck ? napMax : DEFAULT_TIMING_CONFIG.sleepCheckNapMaxHours,
    sleepCheckNapDefaultHours: validNapCheck ? napDefault : DEFAULT_TIMING_CONFIG.sleepCheckNapDefaultHours,
    sleepCheckNightHours: boundedInt(read('sleepCheckNightHours'), 6, 18, DEFAULT_TIMING_CONFIG.sleepCheckNightHours),
    bedtimeWindowMin: boundedInt(read('bedtimeWindowMin'), 120, 480, DEFAULT_TIMING_CONFIG.bedtimeWindowMin),
    activityRecentCount: boundedInt(read('activityRecentCount'), 3, 30, DEFAULT_TIMING_CONFIG.activityRecentCount),
    activityHistoryDays: boundedInt(read('activityHistoryDays'), 3, 30, DEFAULT_TIMING_CONFIG.activityHistoryDays),
    wakeWindowMaxHours: boundedInt(read('wakeWindowMaxHours'), 4, 16, DEFAULT_TIMING_CONFIG.wakeWindowMaxHours),
    recentLookbackDays: boundedInt(read('recentLookbackDays'), 1, 14, DEFAULT_TIMING_CONFIG.recentLookbackDays),
    nursingMaxMin: boundedInt(read('nursingMaxMin'), ENTRY_MAX_FLOOR, NURSING_MAX_CEILING, DEFAULT_TIMING_CONFIG.nursingMaxMin),
    pumpMaxMin: boundedInt(read('pumpMaxMin'), ENTRY_MAX_FLOOR, PUMP_MAX_CEILING, DEFAULT_TIMING_CONFIG.pumpMaxMin),
    activityMaxMin: boundedInt(read('activityMaxMin'), ENTRY_MAX_FLOOR, ACTIVITY_MAX_CEILING, DEFAULT_TIMING_CONFIG.activityMaxMin),
  }
}
