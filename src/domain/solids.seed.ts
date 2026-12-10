import type { SolidsConfig } from './solids.model.js'

/** Starting values planted by seed `solids-v1`; also the per-key fallback when a stored value is unreadable. CDC guidance. */
export const DEFAULT_SOLIDS_CONFIG: SolidsConfig = {
  minMonths: 4,
  readyMonths: 6,
  cardMaxMonths: 7,
  tooEarlyText: 'The CDC advises no solid food before 4 months; about 6 months is recommended. It is your call.',
  earlyText: 'About 6 months is recommended for solids. Watch for good head control first. It is your call.',
  headControlText: 'Before solids, check your baby holds their head steady. It is your call.',
}

/** settings key for each SolidsConfig field. */
export const SOLIDS_SETTING_KEYS: Readonly<Record<keyof SolidsConfig, string>> = {
  minMonths: 'solidsMinMonths',
  readyMonths: 'solidsReadyMonths',
  cardMaxMonths: 'solidsCardMaxMonths',
  tooEarlyText: 'solidsTooEarlyText',
  earlyText: 'solidsEarlyText',
  headControlText: 'solidsHeadControlText',
}
