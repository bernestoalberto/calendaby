export interface ActivityDay {
  day: number // local midnight, epoch ms
  /** Minutes per activity type id; a type logged without a duration shows 0. */
  byType: Record<string, number>
  totalMin: number
  sessions: number
}

export interface TrackerDay {
  readonly day: number // local midnight, epoch ms
  readonly value: number
  readonly count: number
  readonly unit: string
}
