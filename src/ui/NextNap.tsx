import { formatMinutes } from '../domain/summary'
import { Badge } from './controls'
import { clock } from './kinds'
import type { NapView, NextNapProps } from './today.model'
import { napBadge, napView } from './todayRules'

/** The next nap or bedtime, as the second half of the Sleep card. Drawn only while the baby is awake. */
export function NextNap({ baby, forecast, napDropped, now }: Readonly<NextNapProps>) {
  const view = napView({ forecast, napDropped, now })
  return (
    <div className="next-nap">
      <NapLines view={view} baby={baby} />
    </div>
  )
}

function NapLines({ view, baby }: Readonly<{ view: NapView; baby: string }>) {
  if (view.kind === 'held') return <p className="nap-meta">No next nap estimate with your day and night hours.</p>
  if (view.kind === 'learning') return <p className="nap-meta">Next nap: log a few naps to learn {baby}'s wake window.</p>
  if (view.kind === 'overdue') {
    return (
      <>
        <p className="nap-label">Awake since</p>
        <p className="nap-time">{clock(view.awakeSince)}</p>
        <p className="nap-meta">Past the usual {formatMinutes(view.wakeWindowMin)}. Log any sleep since.</p>
      </>
    )
  }
  const { left, nextNapAt, sleepKind } = view
  const badge = napBadge(left)
  return (
    <>
      <p className="nap-label">{sleepKind === 'bedtime' ? 'Predicted bedtime' : 'Predicted nap'}</p>
      <p className="nap-time">
        {clock(nextNapAt)} <Badge tone={badge.tone}>{badge.text}</Badge>
      </p>
      <p className="nap-meta">
        {Math.abs(left)} min {left < 0 ? 'over' : 'left'}
      </p>
    </>
  )
}
