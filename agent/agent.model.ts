import type { AgentRequest } from '../src/agents/remote.js'
import type { BabyEvent } from '../src/domain/events.js'
import type { Schedule } from '../src/domain/schedule.js'

export type Mode = AgentRequest['mode']

export interface PredictionInput {
  /** Events as logged, before the timezone shift. */
  all: BabyEvent[]
  nowMs: number
  /** Moves server-local wall clock onto the parent's. */
  shiftMs: number
  /** The request time with the parent's UTC offset. */
  nowIso: string
  schedule: Schedule
  babyName: string
}
