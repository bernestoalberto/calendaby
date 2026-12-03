import { z } from 'zod'
import { SOURCES, type SourceId } from './sources.js'

const SOURCE_IDS = Object.keys(SOURCES) as [SourceId, ...SourceId[]]

const validRegex = (pattern: string): boolean => {
  try {
    new RegExp(pattern, 'i')
    return true
  } catch {
    // Reject corrupted regex patterns read from storage.
    return false
  }
}

export const UrgencySchema = z.enum(['emergency', 'call-now', 'call-soon'])
export type Urgency = z.infer<typeof UrgencySchema>

export const RedFlagSchema = z.object({
  id: z.string().min(1),
  urgency: UrgencySchema,
  from: z.number().int().nonnegative(),
  to: z.number().int().positive(),
  patterns: z.array(z.string().min(1).refine(validRegex, 'invalid regex')).min(1).readonly(),
  say: z.string().min(1),
  source: z.enum(SOURCE_IDS),
  sort: z.number().int().nonnegative(),
})
export type RedFlag = z.infer<typeof RedFlagSchema>

export type Screen = { flags: RedFlag[]; dosing: boolean }

export type RedFlagDbRow = {
  id: string
  urgency: string
  fromWeeks: number
  toWeeks: number
  patterns: string
  say: string
  source: string
  sort: number
}
