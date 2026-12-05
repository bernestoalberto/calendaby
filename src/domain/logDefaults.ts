import { OZ, type Unit } from '../ui/time'
import type { BabyEvent } from './events'
import type { LogDefaults, LogDefaultsInput } from './logDefaults.model'

const SAMPLE_LIMIT = 10
const QUARTER_OZ = 4

function displayAmount(ml: number, unit: Unit): number {
  return unit === 'oz' ? Math.round((ml / OZ) * QUARTER_OZ) / QUARTER_OZ : Math.round(ml)
}

/** Picks the most frequent value in newest-first order; ties go to the most recent entry. */
function typicalValue<T extends string | number>(newestFirst: readonly T[]): T | undefined {
  if (newestFirst.length === 0) return undefined
  const counts = new Map<T, number>()
  let best = newestFirst[0]
  let bestCount = 0
  for (const value of newestFirst) {
    const next = (counts.get(value) ?? 0) + 1
    counts.set(value, next)
    if (next > bestCount) {
      bestCount = next
      best = value
    }
  }
  return best
}

function recentOf<K extends BabyEvent['kind']>(events: readonly BabyEvent[], kind: K): Extract<BabyEvent, { kind: K }>[] {
  const out: Extract<BabyEvent, { kind: K }>[] = []
  for (let i = events.length - 1; i >= 0 && out.length < SAMPLE_LIMIT; i--) {
    const e = events[i]
    if (e.kind === kind) out.push(e as Extract<BabyEvent, { kind: K }>)
  }
  return out
}

/** Derives pre-filled Log form defaults from the baby's recent logged events. */
export function predictLogDefaults(input: LogDefaultsInput): LogDefaults {
  const bottles = recentOf(input.events, 'feed').filter((e) => e.method === 'bottle')
  const milk = bottles[0]?.milk ?? 'breastmilk'
  const bottleMl = typicalValue(bottles.flatMap((e) => (e.amountMl ? [displayAmount(e.amountMl, input.unit)] : [])))

  const meds = recentOf(input.events, 'med')
  const med = meds[0]?.name ?? input.defaultMed
  const doseMl = typicalValue(meds.filter((e) => e.name === med && e.doseMl !== undefined).map((e) => e.doseMl!))

  const activities = recentOf(input.events, 'activity').filter((e) => input.activityIds.has(e.type))
  const activity = activities[0]?.type ?? input.defaultActivity
  const actMin = typicalValue(activities.filter((e) => e.type === activity && e.durationMin !== undefined).map((e) => e.durationMin!))

  const pumps = recentOf(input.events, 'pump')
  const pumpMl = typicalValue(pumps.flatMap((e) => (e.amountMl ? [displayAmount(e.amountMl, input.unit)] : [])))
  const pumpSide = pumps.find((e) => e.side !== undefined)?.side ?? null
  const pumpMin = typicalValue(pumps.flatMap((e) => (e.durationMin !== undefined ? [e.durationMin] : [])))

  return {
    milk,
    amount: bottleMl ?? null,
    med,
    dose: doseMl !== undefined ? String(doseMl) : '',
    activity,
    minutes: actMin !== undefined ? String(actMin) : '',
    pumpAmount: pumpMl !== undefined ? String(pumpMl) : '',
    pumpSide,
    pumpMinutes: pumpMin !== undefined ? String(pumpMin) : '',
  }
}
