import { z } from 'zod'
import { SOURCES, type SourceId } from './sources.js'

const SOURCE_IDS = Object.keys(SOURCES) as [SourceId, ...SourceId[]]

const CheckupSchema = z.object({
  at: z.number().nonnegative(),
  label: z.string().min(1),
  vaccines: z.array(z.string()),
})

export type Checkup = z.infer<typeof CheckupSchema>

export const CheckupScheduleSchema = z.object({
  name: z.string().min(1),
  note: z.string().min(1),
  sources: z.array(z.enum(SOURCE_IDS)).min(1),
  visits: z.array(CheckupSchema),
})

export type CheckupSchedule = z.infer<typeof CheckupScheduleSchema>
export type Region = 'us'
