import type { TimingConfig } from './timingConfig.model'

export const DEFAULT_TIMING_CONFIG: TimingConfig = {
  duplicateWindowSec: 120,
  napWindDownMin: 15,
  visitLeaveLeadMin: 30,
  calendarMarginMin: 30,
  predictionLookbackDays: 7,
  predictionMinSamples: 3,
  insightsMinGapHours: 6,
  insightsDailyHours: 24,
}

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw)
  return raw !== undefined && Number.isInteger(n) && n > 0 ? n : fallback
}

/** Reads timing and prediction thresholds from SQLite `settings`, falling back per key only if unreadable. */
export function parseTimingConfig(read: (key: string) => string | undefined): TimingConfig {
  return {
    duplicateWindowSec: positiveInt(read('duplicateWindowSec'), DEFAULT_TIMING_CONFIG.duplicateWindowSec),
    napWindDownMin: positiveInt(read('napWindDownMin'), DEFAULT_TIMING_CONFIG.napWindDownMin),
    visitLeaveLeadMin: positiveInt(read('visitLeaveLeadMin'), DEFAULT_TIMING_CONFIG.visitLeaveLeadMin),
    calendarMarginMin: positiveInt(read('calendarMarginMin'), DEFAULT_TIMING_CONFIG.calendarMarginMin),
    predictionLookbackDays: positiveInt(read('predictionLookbackDays'), DEFAULT_TIMING_CONFIG.predictionLookbackDays),
    predictionMinSamples: positiveInt(read('predictionMinSamples'), DEFAULT_TIMING_CONFIG.predictionMinSamples),
    insightsMinGapHours: positiveInt(read('insightsMinGapHours'), DEFAULT_TIMING_CONFIG.insightsMinGapHours),
    insightsDailyHours: positiveInt(read('insightsDailyHours'), DEFAULT_TIMING_CONFIG.insightsDailyHours),
  }
}
