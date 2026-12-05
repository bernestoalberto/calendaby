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

/** Batch 2 (`uiChoices-v2` seed): Appearance, Diaper contents, Side, and Analytics ranges. */
export const UI_CHOICES_V2: readonly UiChoiceSeedRow[] = [
  { grp: 'appearanceBackground', value: 'gingham', label: 'Gingham', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'appearanceBackground', value: 'plain', label: 'Plain', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'appearanceShape', value: 'sharp', label: 'Sharp', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'appearanceShape', value: 'soft', label: 'Soft', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'appearanceShape', value: 'round', label: 'Round', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'appearanceLook', value: 'default', label: 'Default', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'appearanceLook', value: 'tint', label: 'Tint', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'appearanceLook', value: 'solid', label: 'Solid', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'appearanceLook', value: 'outline', label: 'Outline', hint: '', icon: '', features: '', sort: 40 },
  { grp: 'diaperContents', value: 'wet', label: 'Wet', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'diaperContents', value: 'dirty', label: 'Dirty', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'diaperContents', value: 'both', label: 'Wet & Dirty', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'side', value: 'left', label: 'Left', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'side', value: 'right', label: 'Right', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'side', value: 'both', label: 'Both', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'analyticsRange', value: '7', label: 'Past 7 Days', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'analyticsRange', value: '30', label: 'Past 30 Days', hint: '', icon: '', features: '', sort: 20 },
]
