import type { NapForecast } from './analytics.model.js'
import type { BabyEvent } from './events.js'

export interface FeedForecast {
  intervalMin: number
  lastFeedAt: number
  nextFeedAt: number
  usualBottleMl?: number
  nextBreastSide?: 'left' | 'right'
}

export interface SleepForecast {
  nap?: NapForecast
  usualNapMin?: number
  expectedWakeAt?: number
  usualBedtimeAt?: number
}

export interface DiaperForecast {
  intervalMin: number
  lastDiaperAt: number
  nextCheckAt: number
}

export interface SmartInsight {
  id: string
  kind: 'sleep' | 'feed' | 'diaper' | 'rhythm'
  tone: 'lilac' | 'sage' | 'oat'
  title: string
  prediction: string
  advice: string
}

export type FeedItem = Extract<BabyEvent, { kind: 'feed' }>
