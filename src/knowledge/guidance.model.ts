import { z } from 'zod'
import { SOURCES, type SourceId } from './sources.js'

export const TOPICS = ['sleep', 'safe-sleep', 'feeding', 'solids', 'diapers', 'milestones'] as const

const SOURCE_IDS = Object.keys(SOURCES) as [SourceId, ...SourceId[]]

export const GuideSchema = z.object({
  topic: z.enum(TOPICS),
  from: z.number().int().nonnegative(),
  to: z.number().int().positive(),
  text: z.string().min(1),
  source: z.enum(SOURCE_IDS),
})

/** Age band in weeks: from is inclusive, to is exclusive. */
export type Guide = z.infer<typeof GuideSchema>
