import { logGapText } from '../domain/notifications'
import { Badge } from './controls'
import { BulbIcon, NoteIcon, ShareIcon } from './icons'
import { useSection } from './themeContext'
import type { HandoffCardProps, LogGapCardProps } from './today.model'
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
