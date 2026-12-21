import type { Unit } from '../ui/time'
import type { FeedChipConfig, FeedChipMilk } from './feedChips.model.js'
import { MIN_FEED } from './feedGuidance.js'
import type { FeedMax } from './feedMax.model.js'

export const MAX_FEED_CHIPS = 6

export const FEED_CHIP_KEYS = {
  show: 'feedChipsShow',
  customOz: 'feedChipAmountsOz',
  customMl: 'feedChipAmountsMl',
  defaultCount: 'feedChipsDefaultCount',
  milk: 'feedChipMilk',
  showMilkButton: 'feedChipShowMilk',
} as const

export const DEFAULT_FEED_CHIPS: FeedChipConfig = {
  show: true,
  customOz: [],
  customMl: [],
  defaultCount: 3,
  milk: 'last',
  showMilkButton: true,
}

const AMOUNT_RE = /^\d{1,3}(\.\d)?$/

/** An amount that fits the unit's feed range, as a trimmed string, or undefined. */
function validAmount(raw: string, unit: Unit, max: FeedMax): string | undefined {
  const value = raw.trim()
  const n = Number(value)
  return AMOUNT_RE.test(value) && n >= MIN_FEED[unit] && n <= max[unit] ? String(n) : undefined
}

function splitAmounts(raw: string | undefined, unit: Unit, max: FeedMax): string[] {
  return (raw ?? '')
    .split(',')
    .map((part) => validAmount(part, unit, max))
    .filter((v): v is string => v !== undefined)
    .slice(0, MAX_FEED_CHIPS)
}

export function parseFeedChips(read: (key: string) => string | undefined, max: FeedMax): FeedChipConfig {
  const count = Number(read(FEED_CHIP_KEYS.defaultCount))
  const milk = read(FEED_CHIP_KEYS.milk)
  return {
    show: read(FEED_CHIP_KEYS.show) !== 'off',
    customOz: splitAmounts(read(FEED_CHIP_KEYS.customOz), 'oz', max),
    customMl: splitAmounts(read(FEED_CHIP_KEYS.customMl), 'ml', max),
    defaultCount: Number.isInteger(count) && count >= 0 && count <= MAX_FEED_CHIPS ? count : DEFAULT_FEED_CHIPS.defaultCount,
    milk: milk === 'formula' || milk === 'breastmilk' ? milk : 'last',
    showMilkButton: read(FEED_CHIP_KEYS.showMilkButton) !== 'off',
  }
}

/** The amounts to show for `unit`: the parent's own list, else the first quick picks, only ones that fit the unit. */
export function feedChipAmounts(config: FeedChipConfig, unit: Unit, quickPicks: readonly string[], max: FeedMax): string[] {
  if (!config.show) return []
  const custom = unit === 'oz' ? config.customOz : config.customMl
  if (custom.length > 0) return custom
  return quickPicks
    .map((v) => validAmount(v, unit, max))
    .filter((v): v is string => v !== undefined)
    .slice(0, config.defaultCount)
}

/** Which milk the quick row starts on. */
export function startingMilk(choice: FeedChipMilk, lastMilk: 'formula' | 'breastmilk'): 'formula' | 'breastmilk' {
  return choice === 'last' ? lastMilk : choice
}

/** Parses a typed list ("2, 4, 5.5"); returns the amounts or the first problem. */
export function parseTypedAmounts(raw: string, unit: Unit, max: FeedMax): { ok: true; amounts: string[] } | { ok: false; error: string } {
  const parts = raw.split(',').map((p) => p.trim()).filter(Boolean)
  if (parts.length > MAX_FEED_CHIPS) return { ok: false, error: `Use at most ${MAX_FEED_CHIPS} amounts` }
  const amounts: string[] = []
  for (const part of parts) {
    const ok = validAmount(part, unit, max)
    if (!ok) return { ok: false, error: `"${part}" must be between ${MIN_FEED[unit]} and ${max[unit]} ${unit === 'oz' ? 'oz' : 'mL'}` }
    amounts.push(ok)
  }
  return { ok: true, amounts }
}
