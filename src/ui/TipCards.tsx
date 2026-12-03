import { logGapText } from '../domain/notifications'
import { BulbIcon, NoteIcon, ShareIcon } from './icons'
import { useSection } from './themeContext'
import type { HandoffCardProps, LogGapCardProps } from './today.model'

export function LogGapCard({ baby, gap, now, onQuick }: Readonly<LogGapCardProps>) {
  const { title, body } = logGapText(baby, gap, now)
  return (
    // A live region rather than <output>, which may not hold a heading or blocks.
    <section className="card tip" aria-live="polite" aria-atomic="true">
      <span className="tip-icon">
        <NoteIcon />
      </span>
      <div>
        <p className="eyebrow">Reminder</p>
        <h3>{title}</h3>
        <p className="muted">{body}</p>
        <div className="tip-actions">
          <button type="button" className="link strong" onClick={() => onQuick('feed')}>
            Log a feed
          </button>
          <button type="button" className="link strong" onClick={() => onQuick('diaper')}>
            Log a diaper
          </button>
          <button type="button" className="link muted" onClick={() => onQuick('note')}>
            All quiet
          </button>
        </div>
      </div>
    </section>
  )
}

export function HandoffCard({ on, brief, onShareHandoff, onAsk }: Readonly<HandoffCardProps>) {
  const sec = useSection('handoff')
  return (
    <section className="card tip" {...sec}>
      <span className="tip-icon">
        <BulbIcon />
      </span>
      <div>
        <p className="eyebrow">Handoff</p>
        <h3>{brief.headline}</h3>
        <div className="tip-actions">
          <button type="button" className="link strong" onClick={onShareHandoff}>
            <ShareIcon width={16} height={16} /> Share handoff
          </button>
          {on('agent') && (
            <button type="button" className="link muted" onClick={() => onAsk()}>
              Ask the agent
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
