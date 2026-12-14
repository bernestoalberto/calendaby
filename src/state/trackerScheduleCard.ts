import { hhmm } from '../domain/trackerSchedule.js'
import type { ClassifiedOccurrence } from '../domain/trackerSchedulePlan.model.js'
import type { TrackerDef } from '../domain/trackerStore.model.js'
import type { DueCardView, DueRow, DueRowKind, Listed } from './trackerScheduleCard.model.js'

/** At most this many missed times are listed; the rest are counted. */
export const DUE_CARD_MISSED_CAP = 5
const HOURS_WIDTH = 2
const ACTIVE_STATE: TrackerDef['state'] = 'active'

/** The note under the card when the cap leaves missed times out. */
export const MISSED_MORE_TEXT = (n: number): string => `${n} more missed`

const clockOf = (minute: number) => {
  const digits = hhmm(minute)
  return `${digits.slice(0, HOURS_WIDTH)}:${digits.slice(HOURS_WIDTH)}`
}

function toRow(o: ClassifiedOccurrence, tracker: TrackerDef, kind: DueRowKind): DueRow {
  const clock = clockOf(o.minute)
  return { key: o.key, trackerId: o.trackerId, label: `${tracker.label} ${clock}`, at: o.at, clock, status: o.status, kind }
}

/** A time that needs the parent's attention; the upcoming one is only shown for context. */
export const needsAttention = (row: Pick<DueRow, 'kind'>): boolean => row.kind !== 'next'

const byAt = (a: Listed, b: Listed) => a.o.at - b.o.at

/**
 * The Today scheduled card: missed times newest first (capped), then due times, then only the earliest upcoming one.
 * Done and skipped times, and times of removed or hidden trackers, are left out.
 */
export function dueCardRows(classified: readonly ClassifiedOccurrence[], trackers: readonly TrackerDef[]): DueCardView {
  const active = new Map(trackers.filter((t) => t.state === ACTIVE_STATE).map((t) => [t.id, t]))
  const listed: Listed[] = classified.flatMap((o) => {
    const tracker = active.get(o.trackerId)
    return tracker ? [{ o, tracker }] : []
  })
  const withStatus = (status: ClassifiedOccurrence['status']) => listed.filter(({ o }) => o.status === status).sort(byAt)
  const missed = withStatus('missed').reverse()
  const next = withStatus('upcoming').slice(0, 1)
  const row = (kind: DueRowKind) => ({ o, tracker }: Listed) => toRow(o, tracker, kind)
  return {
    rows: [...missed.slice(0, DUE_CARD_MISSED_CAP).map(row('missed')), ...withStatus('due').map(row('due')), ...next.map(row('next'))],
    moreMissed: Math.max(0, missed.length - DUE_CARD_MISSED_CAP),
  }
}
