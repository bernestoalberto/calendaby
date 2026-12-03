import { formatMinutes } from '../domain/summary'
import { BottleIcon, ChevronRightIcon, DiaperIcon, FaceIcon, MoonIcon, PumpIcon } from './icons'
import { useSection } from './themeContext'
import { formatAmount } from './time'
import type { TotalsCardProps, TotalTileProps } from './today.model'

export function TotalsCard({ on, day, unit, sleepGoalHours, sleepGoalNote, onFullStats }: Readonly<TotalsCardProps>) {
  const sec = useSection('totals')
  return (
    <section className="card totals" {...sec}>
      <div className="card-head">
        <h3>
          <span className="ring-glyph" aria-hidden="true" />
          {"Today's Totals"}
        </h3>
        {on('analytics') && (
          <button type="button" className="link" onClick={onFullStats}>
            Full stats <ChevronRightIcon width={16} height={16} />
          </button>
        )}
      </div>
      <div className="mini-tiles">
        <TotalTile icon={<BottleIcon />} label="Feeds">
          <b>{day.feedMl ? formatAmount(day.feedMl, unit) : day.feeds}</b>
          {day.feedMl ? <small> ({day.feeds}x)</small> : null}
        </TotalTile>
        <TotalTile icon={<DiaperIcon />} label="Diapers">
          <b>{day.changes === 1 ? '1 change' : `${day.changes} changes`}</b>
        </TotalTile>
        {on('activities') && day.tummyMinutes > 0 && (
          <TotalTile icon={<FaceIcon />} label="Tummy time">
            <b>{formatMinutes(day.tummyMinutes)}</b>
          </TotalTile>
        )}
        {on('pumping') && day.pumpMl > 0 && (
          <TotalTile icon={<PumpIcon />} label="Pumped">
            <b>{formatAmount(day.pumpMl, unit)}</b>
          </TotalTile>
        )}
      </div>
      <div className="goal-row">
        <span>
          <MoonIcon width={18} height={18} /> Sleep
        </span>
        <span>
          <b>{formatMinutes(day.sleepMinutes)}</b> / {sleepGoalHours}h goal
        </span>
      </div>
      {sleepGoalNote && <p className="muted small">{sleepGoalNote}</p>}
      <progress className="progress" aria-label="Sleep toward the daily goal" max={sleepGoalHours * 60} value={day.sleepMinutes} />
    </section>
  )
}

function TotalTile({ icon, label, children }: Readonly<TotalTileProps>) {
  return (
    <div>
      <span className="mini-icon">{icon}</span>
      <span>
        <small>{label}</small>
        {children}
      </span>
    </div>
  )
}
