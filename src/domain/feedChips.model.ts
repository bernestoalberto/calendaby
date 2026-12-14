export type FeedChipMilk = 'last' | 'formula' | 'breastmilk'

/** What a parent chose for the quick row on the Feed card; stored per phone in `settings`. */
export interface FeedChipConfig {
  show: boolean
  /** Amounts the parent typed for each unit; empty means "the first few quick picks". */
  customOz: string[]
  customMl: string[]
  /** How many quick picks show when there is no custom list. */
  defaultCount: number
  milk: FeedChipMilk
  showMilkButton: boolean
}
