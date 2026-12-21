import { z } from 'zod'

/** Every Today card the app can render. Their starting order comes from the today_card table; the parent's own order is stored on the phone. */
export const CARD_IDS = [
  'sayIt',
  'logGap',
  'addWidget',
  'solidsTip',
  'scheduled',
  'course',
  'feed',
  'diaper',
  'sleep',
  'med',
  'activity',
  'pump',
  'nap',
  'trackers',
  'insights',
  'sleepIssues',
  'growth',
  'vaccines',
  'totals',
  'comingUp',
  'handoff',
] as const

export type CardId = (typeof CARD_IDS)[number]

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

/**
 * Stored text to a full order over `defaults`, the card ids from the today_card table in its sort order.
 * Ids the table does not have are dropped, and a row the saved order has never seen appears after its table neighbour.
 */
export function parseCardOrder(raw: string | undefined, defaults: readonly CardId[]): CardId[] {
  const known = new Set(defaults)
  const order = [...new Set(Stored.parse(raw ? readJson(raw) : []).filter(isCardId))].filter((id) => known.has(id))
  defaults.forEach((id, i) => {
    if (order.includes(id)) return
    const before = defaults.slice(0, i).findLast((other) => order.includes(other))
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
