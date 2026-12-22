/** Which of the two methods on the Breastfeeding tab are switched on, or shown. */
export interface FeedingSwitches {
  nursing: boolean
  pumping: boolean
}

/** When each unsaved nursing or pump stopwatch was started; absent when there is none. */
export interface FeedingTimers {
  nursing?: number
  pumping?: number
}

/** The two Log tabs a feed is recorded on. */
export type FeedTab = 'feed' | 'breast'
