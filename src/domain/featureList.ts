import type { FeatureOn } from './choices.model'

/** Separates the feature ids stored in one `features` text column (today_card, ui_choice). */
const FEATURE_SEPARATOR = ','

/** The feature ids in a stored `features` text: split on commas, trimmed, empties dropped. */
export const splitFeatures = (text: string): string[] =>
  text
    .split(FEATURE_SEPARATOR)
    .map((f) => f.trim())
    .filter((f) => f.length > 0)

/** A feature check that treats every switch as on: shows every row. */
export const ALWAYS_ON: FeatureOn = () => true
