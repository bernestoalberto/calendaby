export type TimingConfig = {
  readonly duplicateWindowSec: number
  readonly napWindDownMin: number
  readonly visitLeaveLeadMin: number
  readonly calendarMarginMin: number
  readonly predictionLookbackDays: number
  readonly predictionMinSamples: number
  readonly insightsMinGapHours: number
  readonly insightsDailyHours: number
}
