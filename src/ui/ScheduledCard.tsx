import { MISSED_MORE_TEXT, needsAttention } from '../state/trackerScheduleCard'
import type { DueRowKind } from '../state/trackerScheduleCard.model'
import { Badge } from './controls'
import { ClockIcon } from './icons'
import type { ScheduledCardProps } from './today.model'
import { TodayCard } from './TodayCard'

const SCHEDULED_TITLE = 'Due now'
const SKIP_TEXT = 'Skip'

const labelId = (key: string) => `scheduled-label-${key}`
const skipId = (key: string) => `scheduled-skip-${key}`

/** Status in words, so it never rests on colour alone. */
const KIND_TEXT: Record<DueRowKind, string> = { missed: 'Missed', due: 'Due', next: 'Next' }

/**
 * Scheduled tracker times that are missed, due or next. Logging the dose clears a row; Skip clears one that was
 * deliberately not given. Draws nothing unless something is missed or due, so "Due now" never shows with nothing due.
 */
export function ScheduledCard({ rows, moreMissed, onSkip }: Readonly<ScheduledCardProps>) {
  const attention = rows.filter(needsAttention).length
  if (attention === 0) return null
  return (
    <TodayCard className="scheduled-card" tone="sage" icon={<ClockIcon />} title={SCHEDULED_TITLE} badge={<Badge>{attention + moreMissed}</Badge>}>
      {/* role="list": Safari drops list semantics when list-style is none. */}
      <ol className="scheduled-rows">
        {rows.map((row) => (
          <li key={row.key} className={`scheduled-row ${row.kind}`}>
            <span className="scheduled-label" id={labelId(row.key)}>{row.label}</span>
            <span className="scheduled-kind">{KIND_TEXT[row.kind]}</span>
            {onSkip && needsAttention(row) && (
              <button type="button" className="chip-button" id={skipId(row.key)} aria-labelledby={`${skipId(row.key)} ${labelId(row.key)}`} onClick={() => onSkip(row.key)}>
                {SKIP_TEXT}
              </button>
            )}
          </li>
        ))}
      </ol>
      {moreMissed > 0 && <p className="muted">{MISSED_MORE_TEXT(moreMissed)}</p>}
    </TodayCard>
  )
}
