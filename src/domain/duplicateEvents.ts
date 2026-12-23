import type { CoParentDuplicate } from './duplicateEvents.model.js'
import type { BabyEvent, DraftEvent } from './events.js'

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** What is being recorded within a kind (phase, activity, milestone, dose, reading). Empty where the kind alone says it. */
function subjectOf(e: DraftEvent | BabyEvent): string {
  switch (e.kind) {
    case 'sleep':
      return e.phase
    case 'activity':
      return e.type
    case 'milestone':
      return JSON.stringify([e.milestoneId, e.state])
    case 'vaccine':
      return JSON.stringify([e.vaccineId, e.dose])
    case 'track':
      // A second reading with another value is a new measurement, not the same one logged twice.
      return e.measure === 'number' ? JSON.stringify([e.trackerId, e.value, e.unit ?? '']) : e.trackerId
    default:
      return ''
  }
}

/** First existing event of the same kind and subject within `windowMs`, or undefined. */
export function findDuplicate(events: readonly BabyEvent[], draft: DraftEvent, windowMs: number): BabyEvent | undefined {
  // Two quick "+1" counts on the same tracker must never be refused as duplicates.
  if (draft.kind === 'track' && draft.measure === 'count') return undefined
  const subject = subjectOf(draft)
  const child = draft.childId ?? 'default'
  return events.find(
    (e) =>
      e.kind === draft.kind &&
      (e.childId ?? 'default') === child &&
      Math.abs(e.at - draft.at) < windowMs &&
      subjectOf(e) === subject,
  )
}

/** Pairs of entries from two different caregivers that match in kind and subject within `windowMs`, newest first. */
export function findCoParentDuplicates(events: readonly BabyEvent[], windowMs: number): CoParentDuplicate[] {
  if (windowMs <= 0 || events.length < 2) return []
  const sorted = [...events].sort((a, b) => a.at - b.at)
  const out: CoParentDuplicate[] = []
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]
    const subject = subjectOf(a)
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]
      if (b.at - a.at >= windowMs) break
      if (a.kind !== b.kind || a.loggedBy === b.loggedBy || (a.childId ?? 'default') !== (b.childId ?? 'default') || subjectOf(b) !== subject) {
        continue
      }
      out.push({
        key: `${a.id}:${b.id}`,
        eventIds: [a.id, b.id],
        kind: a.kind,
        at: b.at,
        caregivers: [a.loggedBy, b.loggedBy],
        message: `Both ${a.loggedBy} and ${b.loggedBy} logged this ${a.kind} around ${clock(b.at)}. Delete one if it's the same event.`,
      })
    }
  }
  return out.sort((a, b) => b.at - a.at)
}
