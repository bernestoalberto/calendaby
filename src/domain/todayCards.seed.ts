import type { TodayCardSeedRow } from './todayCards.model'

/** todayCards-v7: the solids tip, after the widget offer. A tip card, not a dashboard card. */
export const TODAY_CARDS_V7: readonly TodayCardSeedRow[] = [{ sort: 35, id: 'solidsTip', label: 'Solids tip', size: 'full', features: '' }]

/** todayCards-v8: scheduled tracker times that are due or missed, after the solids tip. Hidden while it has no rows. */
export const TODAY_CARDS_V8: readonly TodayCardSeedRow[] = [{ sort: 36, id: 'scheduled', label: 'Due now', size: 'full', features: '' }]

/** todayCards-v9: the last pump, for parents who pump. Hidden until something is pumped and while pumping is off. */
export const TODAY_CARDS_V9: readonly TodayCardSeedRow[] = [{ sort: 76, id: 'pump', label: 'Last pump', size: 'half', features: 'pumping' }]

/** todayCards-v10: a running prescription course (day, next dose), after the due-now card. Hidden while there is none. */
export const TODAY_CARDS_V10: readonly TodayCardSeedRow[] = [{ sort: 37, id: 'course', label: 'Prescription course', size: 'full', features: '' }]

/**
 * The Today cards a fresh phone starts with, planted into `today_card` by the todayCards-v1 seed.
 * Frozen once shipped: a new card goes in a NEW seed with a new id (see seeds.ts), never into this list.
 */
export const DEFAULT_TODAY_CARDS: readonly TodayCardSeedRow[] = [
  { sort: 10, id: 'sayIt', label: 'Say-it box', size: 'full', features: 'freeText' },
  { sort: 20, id: 'logGap', label: 'Log reminder', size: 'full', features: '' },
  { sort: 30, id: 'addWidget', label: 'Widget offer', size: 'full', features: '' },
  { sort: 40, id: 'feed', label: 'Last feed', size: 'half', features: '' },
  { sort: 50, id: 'diaper', label: 'Last diaper', size: 'half', features: '' },
  { sort: 60, id: 'sleep', label: 'Last sleep', size: 'half', features: '' },
  { sort: 70, id: 'med', label: 'Last medicine', size: 'half', features: '' },
  { sort: 80, id: 'nap', label: 'Next nap', size: 'full', features: 'napForecast' },
  { sort: 90, id: 'insights', label: 'Assistant notes', size: 'full', features: 'aiInsights' },
  { sort: 100, id: 'sleepIssues', label: 'Sleep log warnings', size: 'full', features: '' },
  { sort: 110, id: 'growth', label: 'Growth', size: 'full', features: 'growth,milestones' },
  { sort: 120, id: 'vaccines', label: 'Vaccines', size: 'full', features: 'vaccines' },
  { sort: 130, id: 'totals', label: "Today's totals", size: 'full', features: 'totals' },
  { sort: 140, id: 'comingUp', label: 'Coming up', size: 'full', features: 'insights' },
  { sort: 150, id: 'handoff', label: 'Handoff', size: 'full', features: 'handoff' },
]
