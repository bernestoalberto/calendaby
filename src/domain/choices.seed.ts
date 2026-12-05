import type { UiChoiceSeedRow } from './choices.model'

/**
 * The option lists a fresh phone starts with, planted into `ui_choice` by the uiChoices-v1 seed.
 * Frozen once shipped: only the timelineFilter and mapScale groups. A later batch goes in a NEW seed with a new id.
 * mapScale values are the hour of the day each label marks.
 */
export const DEFAULT_UI_CHOICES: readonly UiChoiceSeedRow[] = [
  { grp: 'timelineFilter', value: 'all', label: 'All Events', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'timelineFilter', value: 'sleep', label: 'Sleep', hint: '', icon: 'moon', features: '', sort: 20 },
  { grp: 'timelineFilter', value: 'feed', label: 'Feeds', hint: '', icon: 'bottle', features: '', sort: 30 },
  { grp: 'timelineFilter', value: 'diaper', label: 'Diapers', hint: '', icon: 'diaper', features: '', sort: 40 },
  { grp: 'timelineFilter', value: 'med', label: 'Meds', hint: '', icon: 'pill', features: '', sort: 50 },
  { grp: 'timelineFilter', value: 'activity', label: 'Activities', hint: '', icon: 'face', features: 'activities,pumping', sort: 60 },
  { grp: 'mapScale', value: '0', label: '12a', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'mapScale', value: '6', label: '6a', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'mapScale', value: '12', label: '12p', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'mapScale', value: '18', label: '6p', hint: '', icon: '', features: '', sort: 40 },
  { grp: 'mapScale', value: '24', label: '12a', hint: '', icon: '', features: '', sort: 50 },
]
