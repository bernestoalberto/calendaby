export interface NapForecast {
  wakeWindowMin: number
  awakeSince?: number
  nextNapAt?: number
  basis?: 'set' | 'own'
  kind?: 'nap' | 'bedtime'
}

export interface NapOutlook {
  forecast: NapForecast | undefined
  napDropped: boolean
}

export interface DayStats {
  day: number // local midnight, epoch ms
  nightMin: number
  dayMin: number
  naps: number
  feeds: number
  nursing: number
  bottles: number
  bottleMl: number
  wet: number
  dirty: number
}
