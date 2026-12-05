export type TimingConfig = {
  readonly duplicateWindowSec: number
  readonly napWindDownMin: number
  readonly visitLeaveLeadMin: number
  readonly calendarMarginMin: number
  readonly predictionLookbackDays: number
  readonly predictionMinSamples: number
  readonly insightsMinGapHours: number
  readonly insightsDailyHours: number
  readonly sleepMaxDayHours: number
  readonly sleepCheckNapMinHours: number
  readonly sleepCheckNapMaxHours: number
  readonly sleepCheckNapDefaultHours: number
  readonly sleepCheckNightHours: number
  readonly bedtimeWindowMin: number
  readonly activityRecentCount: number
  readonly activityHistoryDays: number
  readonly wakeWindowMaxHours: number
  readonly recentLookbackDays: number
}
