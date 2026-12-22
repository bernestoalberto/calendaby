import { z } from 'zod'
import { CARD_IDS } from './cardOrder'
import { splitFeatures } from './featureList'

const TODAY_CARD_SIZES = ['half', 'full'] as const

const TodayCardSizeSchema = z.enum(TODAY_CARD_SIZES)
type TodayCardSize = z.infer<typeof TodayCardSizeSchema>

/** One row of `today_card` as SQLite returns it. */
export type TodayCardDbRow = {
  id: string
  label: string
  sort: number
  size: string
  features: string
  enabled: number
}

const TodayCardSchema = z.object({
  id: z.enum(CARD_IDS),
  label: z.string().min(1),
  sort: z.number().int(),
  size: TodayCardSizeSchema,
  features: z.string().transform(splitFeatures),
  enabled: z.number().int().transform((n) => n === 1),
})

/** A Today card as the app uses it: which card, its name, place, width, the feature switches it needs, and whether it shows. */
export type TodayCardRow = z.infer<typeof TodayCardSchema>

/** The starting row a seed plants for one card. Features are kept as the stored text. */
export interface TodayCardSeedRow {
  /** `nap` was a card of its own until todayCards-v11 merged it into Sleep; its shipped seed row stays as it was. */
  id: TodayCardRow['id'] | 'nap'
  label: string
  sort: number
  size: TodayCardSize
  features: string
}

/** Reads one stored row; a row that does not fit (unknown card, bad size) gives undefined so it is skipped. */
export function parseTodayCardRow(row: TodayCardDbRow): TodayCardRow | undefined {
  const parsed = TodayCardSchema.safeParse(row)
  return parsed.success ? parsed.data : undefined
}
