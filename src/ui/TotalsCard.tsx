import {
  dayFraction,
  DEFAULT_DIAPER_DAILY_TARGET,
  DEFAULT_FEED_DAILY_TARGET,
  DEFAULT_TUMMY_GOAL_MIN,
  metricClass,
  progressTone,
} from '../domain/metricTone'
import { formatMinutes } from '../domain/summary'
import { BottleIcon, DiaperIcon, FaceIcon, MoonIcon, PumpIcon } from './icons'
import { useSection } from './themeContext'
import { formatAmount } from './time'
import type { TotalsCardProps, TotalTileProps } from './today.model'
import { TodayCard } from './TodayCard'

export function TotalsCard({
  on,
  day,
  unit,
  sleepGoalHours,
  sleepGoalNote,
  tummyGoalMin = DEFAULT_TUMMY_GOAL_MIN,
  now,
  schedule,
  onFullStats,
}: Readonly<TotalsCardProps>) {
  const sec = useSection('totals')
  const elapsed = dayFraction(now, schedule)
  const feedTone = metricClass(progressTone(day.feeds, DEFAULT_FEED_DAILY_TARGET, elapsed))
  const diaperTone = metricClass(progressTone(day.changes, DEFAULT_DIAPER_DAILY_TARGET, elapsed))
  const tummyTone = metricClass(progressTone(day.tummyMinutes, tummyGoalMin, elapsed))
  const sleepTone = metricClass(progressTone(day.sleepMinutes, sleepGoalHours * 60, elapsed))
  return (
    <TodayCard
      className="totals"
      tone="lilac"
      icon={<span className="ring-glyph" />}
      title="Today's Totals"
      section={sec}
      actions={[on('analytics') && { label: 'Full stats', onClick: onFullStats }]}
    >
      <div className="mini-tiles">
        <TotalTile icon={<BottleIcon />} label="Feeds">
          <b className={feedTone}>{day.feedMl ? formatAmount(day.feedMl, unit) : day.feeds}</b>
          {day.feedMl ? <small> ({day.feeds}x)</small> : null}
        </TotalTile>
        <TotalTile icon={<DiaperIcon />} label="Diapers">
          <b className={diaperTone}>{day.changes === 1 ? '1 change' : `${day.changes} changes`}</b>
        </TotalTile>
        {on('activities') && day.tummyMinutes > 0 && (
          <TotalTile icon={<FaceIcon />} label="Tummy time">
            <b className={tummyTone}>{formatMinutes(day.tummyMinutes)}</b>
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
          <b className={sleepTone}>{formatMinutes(day.sleepMinutes)}</b> / {sleepGoalHours}h goal
        </span>
      </div>
      <p className="muted small">
        Day {formatMinutes(day.daySleepMinutes)} · Night {formatMinutes(day.nightSleepMinutes)}
      </p>
      {sleepGoalNote && <p className="muted small">{sleepGoalNote}</p>}
      <progress className="progress" aria-label="Sleep toward the daily goal" max={sleepGoalHours * 60} value={day.sleepMinutes} />
    </TodayCard>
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
