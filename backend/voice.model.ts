import type { BabyEvent } from '../src/domain/events.js'
import type { Schedule } from '../src/domain/schedule.js'
import type { Unit } from '../src/ui/time.js'
import type { VOICE_SOURCES } from './voice.js'

type VoiceSource = keyof typeof VOICE_SOURCES

/** Who is speaking, through which assistant, and when. */
export interface VoiceRequest {
  userId: string
  now: Date
  source: VoiceSource
}

export interface VoiceLogInput extends VoiceRequest {
  text: string
}

export interface VoiceContext {
  householdId: string
  /** The household's entries over the lookback asked for, oldest first. */
  events: BabyEvent[]
  nowMs: number
  zone: string
  shift: number
  unit: Unit
  baby: string
  birth?: string
  schedule: Schedule
  /** What this parent's entries through this assistant carry in `loggedBy`. */
  loggedBy: string
}

export interface VoiceLogResult {
  stored: BabyEvent[]
  /** Entries already in the log within the duplicate window, so not stored again. */
  repeated: BabyEvent[]
  unsure: string[]
  reply: string
}

export interface VoiceUndoResult {
  removed?: BabyEvent
  reply: string
}
