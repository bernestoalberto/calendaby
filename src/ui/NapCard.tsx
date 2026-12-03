import { formatMinutes } from '../domain/summary'
import { Badge } from './controls'
import { MoonIcon, SparkIcon } from './icons'
import { clock } from './kinds'
import { useSection } from './themeContext'
import { duration } from './time'
import type { NapCardProps, NapShellProps, PredictedNapCardProps } from './today.model'
import { napBadge, napView, sleepAction } from './todayRules'
import { TodayCard } from './TodayCard'

const RING_RADIUS = 44
const RING_LENGTH = 2 * Math.PI * RING_RADIUS

export function NapCard({ asleep, baby, current, forecast, napDropped, now, onToggleSleep }: Readonly<NapCardProps>) {
  const view = napView({ asleep, current, forecast, napDropped, now })
  const actions = [sleepAction(asleep, onToggleSleep, 'next nap')]
  if (view.kind === 'sleeping') {
    return (
      <NapShell tone="sleep" icon={<MoonIcon />} title="Sleeping" badge={<Badge tone="sage">Resting</Badge>} actions={actions}>
        <p className="nap-label">Asleep since {clock(view.since)}</p>
        <p className="nap-time">{duration(now - view.since)}</p>
        {view.wakeWindowMin !== undefined && <p className="nap-meta">Usual wake window: {formatMinutes(view.wakeWindowMin)}</p>}
      </NapShell>
    )
  }
  if (view.kind === 'held') {
    return (
      <NapShell tone="lilac" icon={<SparkIcon />} title="Next Nap" badge={<Badge tone="lilac">No estimate</Badge>} actions={actions}>
        <p className="nap-meta">No estimate for this wake-up: with your day and night hours, your set window is not used for it.</p>
      </NapShell>
    )
  }
  if (view.kind === 'learning') {
    return (
      <NapShell tone="lilac" icon={<SparkIcon />} title="Next Nap" badge={<Badge tone="lilac">Learning</Badge>} actions={actions}>
        <p className="nap-meta">
          Log a few naps and Calendaby will learn {baby}'s wake window and predict the next one. It uses only your own logs.
        </p>
      </NapShell>
    )
  }
  if (view.kind === 'overdue') {
    return (
      <NapShell tone="lilac" icon={<SparkIcon />} title="Next Nap" badge={<Badge>Check logs</Badge>} actions={actions}>
        <p className="nap-label">Last sleep ended</p>
        <p className="nap-time">{clock(view.awakeSince)}</p>
        <p className="nap-meta">
          That's {duration(now - view.awakeSince)} ago, well past {baby}'s usual {formatMinutes(view.wakeWindowMin)} wake window. Log any sleep since
          then and the estimate will update.
        </p>
      </NapShell>
    )
  }
  return <PredictedNap {...view} actions={actions} />
}

function PredictedNap({ left, progress, nextNapAt, awakeSince, wakeWindowMin, basis, sleepKind, actions }: Readonly<PredictedNapCardProps>) {
  const badge = napBadge(left)
  const late = left < 0
  const bedtime = sleepKind === 'bedtime'
  return (
    <NapShell tone="lilac" icon={<SparkIcon />} title={bedtime ? 'Bedtime' : 'Next Nap'} badge={<Badge tone={badge.tone}>{badge.text}</Badge>} actions={actions}>
      <div className="nap-body">
        <div>
          <p className="nap-label">{bedtime ? 'Predicted bedtime' : 'Predicted nap'}</p>
          <p className="nap-time">{clock(nextNapAt)}</p>
          <p className="nap-meta">{basis === 'set' ? 'Your window' : 'Wake window'}: {formatMinutes(wakeWindowMin)}</p>
          <p className="nap-meta">Awake since: {clock(awakeSince)}</p>
        </div>
        <svg className="nap-ring" viewBox="0 0 108 108" role="img" aria-label={`${Math.abs(left)} minutes ${late ? 'over' : 'left'}`}>
          <circle cx="54" cy="54" r={RING_RADIUS} className="ring-track" />
          <circle cx="54" cy="54" r={RING_RADIUS} className="ring-fill" strokeDasharray={RING_LENGTH} strokeDashoffset={RING_LENGTH * (1 - progress)} />
          <text x="54" y="54" className="ring-num">
            {Math.abs(left)}
          </text>
          <text x="54" y="72" className="ring-label">
            {late ? 'MINS OVER' : 'MINS LEFT'}
          </text>
        </svg>
      </div>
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
