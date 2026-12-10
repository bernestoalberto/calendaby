import { logGapText } from '../domain/notifications'
import { Badge } from './controls'
import { BulbIcon, NoteIcon, ShareIcon } from './icons'
import { useSection } from './themeContext'
import type { HandoffCardProps, LogGapCardProps, SolidsTipCardProps } from './today.model'
import { TodayCard } from './TodayCard'

export function LogGapCard({ baby, gap, now, onQuick }: Readonly<LogGapCardProps>) {
  const { title, body } = logGapText(baby, gap, now)
  return (
    // A live region rather than <output>, which may not hold a heading or blocks.
    <TodayCard
      className="tip"
      tone="lilac"
      icon={<NoteIcon />}
      title={title}
      badge={<Badge>Reminder</Badge>}
      live
      actions={[
        { label: 'Log a feed', onClick: () => onQuick('feed') },
        { label: 'Log a diaper', onClick: () => onQuick('diaper') },
        { label: 'All quiet', onClick: () => onQuick('note') },
      ]}
    >
      <p className="muted">{body}</p>
    </TodayCard>
  )
}

const SOLIDS_TIP_TITLE = 'Solids are coming up'
const SOLIDS_TIP_BODY = 'When you offer a first taste, log what they tried on the Solids tab.'

export function SolidsTipCard({ baby, tip, onQuick }: Readonly<SolidsTipCardProps>) {
  return (
    <TodayCard
      className="tip"
      tone="lilac"
      icon={<BulbIcon />}
      title={SOLIDS_TIP_TITLE}
      badge={<Badge>Tip</Badge>}
      actions={[{ label: `Log ${baby || 'baby'}'s first taste`, onClick: () => onQuick('solids') }]}
    >
      <p className="muted">{tip.advice ?? SOLIDS_TIP_BODY}</p>
    </TodayCard>
  )
}

export function HandoffCard({ on, brief, onShareHandoff, onAsk }: Readonly<HandoffCardProps>) {
  const sec = useSection('handoff')
  return (
    <TodayCard
      className="tip"
      tone="lilac"
      icon={<BulbIcon />}
      title="Handoff"
      section={sec}
      actions={[
        { label: 'Share handoff', icon: <ShareIcon width={16} height={16} />, onClick: onShareHandoff },
        on('agent') && { label: 'Ask the agent', onClick: () => onAsk() },
      ]}
    >
      <p className="card-lead">{brief.headline}</p>
    </TodayCard>
  )
}
