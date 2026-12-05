import { z } from 'zod'
import type { Tab } from '../app.model.js'

export const WHATS_NEW_TABS = [
  'today',
  'timeline',
  'activity',
  'log',
  'analytics',
  'growth',
  'vaccines',
  'calendar',
  'agent',
  'profile',
] as const satisfies readonly Tab[]

export interface WhatsNewItem {
  readonly id: string
  readonly title: string
  readonly body: string
  readonly tab: Tab
  readonly target: string
  readonly where: string
  readonly sort: number
  readonly seen: boolean
}

export type WhatsNewDbRow = {
  readonly id: string
  readonly title: string
  readonly body: string
  readonly tab: string
  readonly target: string
  readonly where: string
  readonly sort: number
  readonly seen: number
}

export const WhatsNewRowSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  body: z.string().min(1),
  tab: z.enum(WHATS_NEW_TABS),
  target: z.string(),
  where: z.string(),
  sort: z.number().int(),
  seen: z.number().int(),
})
