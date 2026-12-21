import type { UiChoiceLabelRename, UiChoiceSeedRow } from './choices.model'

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

/** Batch 3 (`uiChoices-v3` seed): Log tabs and main bottom navigation. */
export const UI_CHOICES_V3: readonly UiChoiceSeedRow[] = [
  { grp: 'logTab', value: 'feed', label: 'Bottle', hint: '', icon: 'bottle', features: '', sort: 10 },
  { grp: 'logTab', value: 'breast', label: 'Breast', hint: '', icon: 'breast', features: '', sort: 20 },
  { grp: 'logTab', value: 'diaper', label: 'Diaper', hint: '', icon: 'diaper', features: '', sort: 30 },
  { grp: 'logTab', value: 'sleep', label: 'Sleep', hint: '', icon: 'moon', features: '', sort: 40 },
  { grp: 'logTab', value: 'med', label: 'Meds & Health', hint: '', icon: 'pill', features: '', sort: 50 },
  { grp: 'logTab', value: 'activity', label: 'Tummy & Play', hint: '', icon: 'face', features: 'activities', sort: 60 },
  { grp: 'logTab', value: 'pump', label: 'Pump', hint: '', icon: 'pump', features: 'pumping', sort: 70 },
  { grp: 'logTab', value: 'growth', label: 'Growth', hint: '', icon: 'ruler', features: 'growth', sort: 80 },
  { grp: 'logTab', value: 'vaccine', label: 'Vaccines', hint: '', icon: 'pill', features: 'vaccines', sort: 90 },
  { grp: 'logTab', value: 'note', label: 'Note', hint: '', icon: 'note', features: '', sort: 100 },
  { grp: 'bottomNav', value: 'today', label: 'Today', hint: '', icon: 'clock', features: '', sort: 10 },
  { grp: 'bottomNav', value: 'timeline', label: 'Timeline', hint: '', icon: 'list', features: 'timeline', sort: 20 },
  { grp: 'bottomNav', value: 'activity', label: 'Activity', hint: '', icon: 'face', features: 'activities', sort: 30 },
  { grp: 'bottomNav', value: 'calendar', label: 'Calendar', hint: '', icon: 'today', features: 'calendar', sort: 40 },
  { grp: 'bottomNav', value: 'agent', label: 'Agent', hint: '', icon: 'spark', features: 'agent', sort: 50 },
]

/** Batch 4 (`uiChoices-v4` seed): Appearance per-section list. */
export const UI_CHOICES_V4: readonly UiChoiceSeedRow[] = [
  { grp: 'themeSection', value: 'topbar', label: 'Top bar', hint: 'Baby name, avatar and the Log button', icon: '', features: '', sort: 10 },
  { grp: 'themeSection', value: 'nap', label: 'Next nap card', hint: 'Prediction and ring', icon: '', features: '', sort: 20 },
  { grp: 'themeSection', value: 'composer', label: 'Say-it box', hint: 'Type or speak to log', icon: '', features: '', sort: 30 },
  { grp: 'themeSection', value: 'last', label: 'Last sleep / feed / diaper cards', hint: 'The summary cards', icon: '', features: '', sort: 40 },
  { grp: 'themeSection', value: 'totals', label: "Today's totals", hint: 'Sleep goal, feeds and diapers', icon: '', features: '', sort: 50 },
  { grp: 'themeSection', value: 'advice', label: 'Advice', hint: 'Predictions and tips', icon: '', features: '', sort: 60 },
  { grp: 'themeSection', value: 'handoff', label: 'Handoff card', hint: 'Share with the next caregiver', icon: '', features: '', sort: 70 },
  { grp: 'themeSection', value: 'nav', label: 'Bottom bar', hint: 'The main tabs', icon: '', features: '', sort: 80 },
]

/** Batch 5 (`uiChoices-v5` seed): Custom tracker timer vibration and haptic options. */
export const UI_CHOICES_V5: readonly UiChoiceSeedRow[] = [
  { grp: 'alertVibration', value: 'pulse', label: 'Pulse (default)', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'alertVibration', value: 'short', label: 'Short buzz', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'alertVibration', value: 'long', label: 'Long buzz', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'alertVibration', value: 'off', label: 'Off', hint: '', icon: '', features: '', sort: 40 },
  { grp: 'alertHaptic', value: 'success', label: 'Success tap (default)', hint: '', icon: '', features: '', sort: 10 },
  { grp: 'alertHaptic', value: 'warning', label: 'Warning tap', hint: '', icon: '', features: '', sort: 20 },
  { grp: 'alertHaptic', value: 'heavy', label: 'Heavy impact', hint: '', icon: '', features: '', sort: 30 },
  { grp: 'alertHaptic', value: 'medium', label: 'Medium impact', hint: '', icon: '', features: '', sort: 40 },
  { grp: 'alertHaptic', value: 'light', label: 'Light impact', hint: '', icon: '', features: '', sort: 50 },
  { grp: 'alertHaptic', value: 'custom', label: 'Custom pattern (ms)', hint: '', icon: '', features: '', sort: 60 },
  { grp: 'alertHaptic', value: 'off', label: 'Off', hint: '', icon: '', features: '', sort: 70 },
]

/** Batch 6 (`uiChoices-v6` seed): the Solids Log tab, after Breast. */
export const UI_CHOICES_V6: readonly UiChoiceSeedRow[] = [
  { grp: 'logTab', value: 'solids', label: 'Solids', hint: '', icon: 'bottle', features: '', sort: 25 },
]

/**
 * appointmentsName-v1: the Calendar tab shows doctor visits, so it reads Visits (short enough for one line at 320px; the screen is titled Appointments). The value stays `calendar`.
 * Also applied to the in-memory fallback, so a phone with a corrupt bottomNav group reads the same label.
 */
export const UI_CHOICE_RENAMES_V1: readonly UiChoiceLabelRename[] = [
  { grp: 'bottomNav', value: 'calendar', from: 'Calendar', to: 'Visits' },
]

/** breastfeedingTab-v1: Nursing and Pumping share one tab, so Breast reads Breastfeeding (the fallback gets it too). */
export const UI_CHOICE_RENAMES_V2: readonly UiChoiceLabelRename[] = [
  { grp: 'logTab', value: 'breast', from: 'Breast', to: 'Breastfeeding' },
]
