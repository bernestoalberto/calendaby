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
}

function boundedInt(raw: string | undefined, min: number, max: number, fallback: number): number {
  const n = Number(raw)
  return raw !== undefined && Number.isInteger(n) && n >= min && n <= max ? n : fallback
}

/** Reads timing and prediction thresholds from SQLite `settings`, falling back per key if unreadable or out of range. */
export function parseTimingConfig(read: (key: string) => string | undefined): TimingConfig {
  const minGap = boundedInt(read('insightsMinGapHours'), 1, 24, DEFAULT_TIMING_CONFIG.insightsMinGapHours)
  const daily = boundedInt(read('insightsDailyHours'), 12, 168, DEFAULT_TIMING_CONFIG.insightsDailyHours)
  const validGaps = daily >= minGap

  return {
    duplicateWindowSec: boundedInt(read('duplicateWindowSec'), 1, 3600, DEFAULT_TIMING_CONFIG.duplicateWindowSec),
    napWindDownMin: boundedInt(read('napWindDownMin'), 5, 60, DEFAULT_TIMING_CONFIG.napWindDownMin),
    visitLeaveLeadMin: boundedInt(read('visitLeaveLeadMin'), 5, 180, DEFAULT_TIMING_CONFIG.visitLeaveLeadMin),
    calendarMarginMin: boundedInt(read('calendarMarginMin'), 5, 120, DEFAULT_TIMING_CONFIG.calendarMarginMin),
    predictionLookbackDays: boundedInt(read('predictionLookbackDays'), 3, 14, DEFAULT_TIMING_CONFIG.predictionLookbackDays),
    predictionMinSamples: boundedInt(read('predictionMinSamples'), 2, 10, DEFAULT_TIMING_CONFIG.predictionMinSamples),
    insightsMinGapHours: validGaps ? minGap : DEFAULT_TIMING_CONFIG.insightsMinGapHours,
    insightsDailyHours: validGaps ? daily : DEFAULT_TIMING_CONFIG.insightsDailyHours,
  }
}
