import { formatMinutes } from '../domain/summary'
import { Badge } from './controls'
import { SparkIcon } from './icons'
import { clock } from './kinds'
import { useSection } from './themeContext'
import type { NapCardProps, NapShellProps, PredictedNapCardProps } from './today.model'
import { napBadge, napView, sleepAction } from './todayRules'
import { TodayCard } from './TodayCard'

/** Next Nap is a half-width card, so every state keeps to a few short lines. */
export function NapCard({ baby, forecast, napDropped, now, onToggleSleep }: Readonly<NapCardProps>) {
  const view = napView({ forecast, napDropped, now })
  // The card is hidden while the baby sleeps, so it only ever offers Sleep.
  const actions = [sleepAction(false, onToggleSleep, 'next nap')]
  if (view.kind === 'held') {
    return (
      <NapShell tone="lilac" icon={<SparkIcon />} title="Next Nap" badge={<Badge tone="lilac">No estimate</Badge>} actions={actions}>
        <p className="nap-meta">Not estimated with your day and night hours.</p>
      </NapShell>
    )
  }
  if (view.kind === 'learning') {
    return (
      <NapShell tone="lilac" icon={<SparkIcon />} title="Next Nap" badge={<Badge tone="lilac">Learning</Badge>} actions={actions}>
        <p className="nap-meta">Log a few naps to learn {baby}'s wake window.</p>
      </NapShell>
    )
  }
  if (view.kind === 'overdue') {
    return (
      <NapShell tone="lilac" icon={<SparkIcon />} title="Next Nap" badge={<Badge>Check logs</Badge>} actions={actions}>
        <p className="nap-label">Awake since</p>
        <p className="nap-time">{clock(view.awakeSince)}</p>
        <p className="nap-meta">Past the usual {formatMinutes(view.wakeWindowMin)}. Log any sleep since.</p>
      </NapShell>
    )
  }
  return <PredictedNap {...view} actions={actions} />
}

function PredictedNap({ left, nextNapAt, sleepKind, actions }: Readonly<PredictedNapCardProps>) {
  const badge = napBadge(left)
  const late = left < 0
  const bedtime = sleepKind === 'bedtime'
  return (
    <NapShell tone="lilac" icon={<SparkIcon />} title={bedtime ? 'Bedtime' : 'Next Nap'} badge={<Badge tone={badge.tone}>{badge.text}</Badge>} actions={actions}>
      <p className="nap-label">{bedtime ? 'Predicted bedtime' : 'Predicted nap'}</p>
      <p className="nap-time">{clock(nextNapAt)}</p>
      <p className="nap-meta">
        {Math.abs(left)} min {late ? 'over' : 'left'}
      </p>
    </NapShell>
  )
}

function NapShell({ children, ...card }: Readonly<NapShellProps>) {
  const sec = useSection('nap')
  return (
    <TodayCard {...card} className="nap" section={sec}>
      <div>{children}</div>
    </TodayCard>
  )
}
