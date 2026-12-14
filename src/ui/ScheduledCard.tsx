import { MISSED_MORE_TEXT } from '../state/trackerScheduleCard'
import type { DueRowKind } from '../state/trackerScheduleCard.model'
import { Badge } from './controls'
import { ClockIcon } from './icons'
import type { ScheduledCardProps } from './today.model'
import { TodayCard } from './TodayCard'

const SCHEDULED_TITLE = 'Due now'

/** Status in words, so it never rests on colour alone. */
const KIND_TEXT: Record<DueRowKind, string> = { missed: 'Missed', due: 'Due', next: 'Next' }

/** Read-only list of scheduled tracker times that are missed, due or next; draws nothing when there are none. */
export function ScheduledCard({ rows, moreMissed }: Readonly<ScheduledCardProps>) {
  if (rows.length === 0) return null
  return (
    <TodayCard className="scheduled-card" tone="sage" icon={<ClockIcon />} title={SCHEDULED_TITLE} badge={<Badge>{rows.length}</Badge>}>
      {/* role="list": Safari drops list semantics when list-style is none. */}
      <ol className="scheduled-rows" role="list">
        {rows.map((row) => (
          <li key={row.key} className={`scheduled-row ${row.kind}`}>
            <span className="scheduled-label">{row.label}</span>
            <span className="scheduled-kind">{KIND_TEXT[row.kind]}</span>
          </li>
        ))}
      </ol>
      {moreMissed > 0 && <p className="muted">{MISSED_MORE_TEXT(moreMissed)}</p>}
    </TodayCard>
  )
}
