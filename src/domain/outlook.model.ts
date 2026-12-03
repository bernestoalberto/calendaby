/** Where a range came from: the parent's set window, the baby's own logs, the age table, or both. */
export type Basis = 'set' | 'own' | 'age' | 'blend'

export interface OutlookItem {
  id: 'nap' | 'wake' | 'feed' | 'bedtime'
  title: string
  from: number
  to: number
  basis: Basis
  note: string
  advice: string
}

export interface Tonight {
  nights: number
  bedtimeFrom?: number
  bedtimeTo?: number
  nightFeeds: number
  longestStretchMin: number
}

export interface Outlook {
  items: OutlookItem[]
  tonight?: Tonight
}

export interface WakeWindow {
  minutes: number
  napIndex: number
}

export interface RangeResult {
  range: [number, number]
  basis: Basis
}

/** A wake window the parent set, ending in a nap or bedtime. */
export interface SetWindow {
  kind: 'nap' | 'bedtime'
  minutes: number
}
