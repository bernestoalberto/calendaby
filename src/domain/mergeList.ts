/**
 * Merges one phone's list edit into the family's list: (stored + (value - base)) - (base - value). The stored order
 * comes first, then the sender's additions in their order. Items match by exact string.
 */
export function mergeList(stored: readonly string[], base: readonly string[], value: readonly string[]): string[] {
  const before = new Set(base)
  const after = new Set(value)
  const removed = new Set(base.filter((s) => !after.has(s)))
  const kept = stored.filter((s) => !removed.has(s))
  const present = new Set(kept)
  const added = value.filter((s) => !before.has(s) && !present.has(s))
  return [...kept, ...added]
}
