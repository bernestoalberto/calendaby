import type { CARD_IDS } from './cardOrder'

/** A Today card the app can render. */
export type CardId = (typeof CARD_IDS)[number]
