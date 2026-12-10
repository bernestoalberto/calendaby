/** The option lists stored in `ui_choice`. Each later batch adds its groups here and in a new seed. */
export type ChoiceGroup =
  | 'timelineFilter'
  | 'mapScale'
  | 'appearanceBackground'
  | 'appearanceShape'
  | 'appearanceLook'
  | 'diaperContents'
  | 'side'
  | 'analyticsRange'
  | 'logTab'
  | 'bottomNav'
  | 'themeSection'
  | 'alertVibration'
  | 'alertHaptic'

/** The Timeline's filter pills. Lives in domain so the store can validate stored rows against it. */
export type TimelineFilter = 'all' | 'sleep' | 'feed' | 'diaper' | 'med' | 'activity'

/** Icon ids a choice row may name; the UI maps each to an icon. An unknown id is dropped, the row kept. */
export type ChoiceIcon =
  | 'moon'
  | 'bottle'
  | 'diaper'
  | 'pill'
  | 'face'
  | 'breast'
  | 'pump'
  | 'ruler'
  | 'note'
  | 'clock'
  | 'list'
  | 'today'
  | 'spark'

/** A `ui_choice` row as SQLite returns it, before validation. */
export type UiChoiceDbRow = {
  grp: string
  value: string
  label: string
  hint: string
  icon: string
  features: string
  sort: number
  enabled: number
}

/** A seed row; enabled is always 1 when planted. */
export interface UiChoiceSeedRow {
  grp: ChoiceGroup
  value: string
  label: string
  hint: string
  icon: string
  features: string
  sort: number
}

/** A validated choice. `features` is any-of; empty means always shown. */
export interface UiChoice {
  group: ChoiceGroup
  value: string
  label: string
  hint: string
  icon?: ChoiceIcon
  features: string[]
  sort: number
  enabled: boolean
}

/** Whether a feature switch is on; used to filter choices by their `features`. */
export type FeatureOn = (feature: string) => boolean

/** A seeded label renamed by a later seed. Applied only while the stored label is still `from`, so a parent's own label stays. */
export interface UiChoiceLabelRename {
  grp: ChoiceGroup
  value: string
  from: string
  to: string
}
