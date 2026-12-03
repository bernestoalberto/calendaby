import { z } from 'zod'

/** The cards on Today, in the order a fresh install shows them. The parent's own order is stored on the phone. */
export const CARD_IDS = [
  'sayIt',
  'logGap',
  'addWidget',
  'feed',
  'diaper',
  'sleep',
  'med',
  'nap',
  'insights',
  'sleepIssues',
  'growth',
  'vaccines',
  'totals',
  'comingUp',
  'handoff',
] as const

export type CardId = (typeof CARD_IDS)[number]

/** Cards that take half the width, so two sit side by side. */
export const SMALL_CARDS: ReadonlySet<CardId> = new Set<CardId>(['feed', 'diaper', 'sleep', 'med'])

const Stored = z.array(z.unknown()).catch([])

function isCardId(value: unknown): value is CardId {
  return (CARD_IDS as readonly unknown[]).includes(value)
}

function readJson(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    // A corrupt value must never stop Today opening; the default order is the safe answer.
    return []
  }
}

/** Stored text to a full order: unknown ids are dropped, and a card added later appears after its usual neighbour. */
export function parseCardOrder(raw: string | undefined): CardId[] {
  const order = [...new Set(Stored.parse(raw ? readJson(raw) : []).filter(isCardId))]
  CARD_IDS.forEach((id, i) => {
    if (order.includes(id)) return
    const before = CARD_IDS.slice(0, i).findLast((other) => order.includes(other))
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id)
  })
  return order
}

/**
 * Puts a card just before another, or after the last card on screen when `before` is null.
 * Cards that are not on screen keep their place.
 */
export function placeCard(order: CardId[], id: CardId, before: CardId | null, visible: ReadonlySet<CardId>): CardId[] {
  if (before === id) return order
  const rest = order.filter((other) => other !== id)
  const last = rest.findLast((other) => visible.has(other))
  let at = rest.length
  if (before) at = rest.indexOf(before)
  else if (last) at = rest.indexOf(last) + 1
  return rest.toSpliced(at, 0, id)
}

/** One step up or down past the neighbour on screen, so a press never appears to do nothing. */
export function stepCard(order: CardId[], id: CardId, step: -1 | 1, visible: ReadonlySet<CardId>): CardId[] {
  const shown = order.filter((other) => visible.has(other))
  const neighbour = shown[shown.indexOf(id) + step]
  if (!neighbour) return order
  const rest = order.filter((other) => other !== id)
  return rest.toSpliced(rest.indexOf(neighbour) + (step > 0 ? 1 : 0), 0, id)
}
