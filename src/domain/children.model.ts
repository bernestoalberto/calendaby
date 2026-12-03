import { z } from 'zod'
import { PhotoSetting } from './photo.js'

export const ChildProfileSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().trim().min(1).max(40),
  birth: z.string().default(''),
  sex: z.enum(['', 'girl', 'boy']).default(''),
  dayStart: z.string().default('07:00'),
  nightStart: z.string().default('19:00'),
  wakeWindows: z.string().default(''),
  napLength: z.string().default(''),
  tummyGoal: z.string().default('30'),
  photo: PhotoSetting.default(''),
})

export type ChildProfile = z.infer<typeof ChildProfileSchema>

export interface NewChildInput {
  readonly id?: string
  readonly name: string
  readonly birth?: string
  readonly sex?: '' | 'girl' | 'boy'
}
