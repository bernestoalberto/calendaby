import { useMemo } from 'react'
import { activityLabel } from '../domain/activities'
import { activityDays } from '../domain/activity'
import { formatMinutes } from '../domain/summary'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import { Badge } from './controls'
import { FaceIcon, PencilIcon } from './icons'
import { clock } from './kinds'
import type { ActivityProps } from './activity.model'

/** Stands in for a day with nothing logged, so lookups need no undefined checks. */
const NO_MINUTES: Readonly<Record<string, number>> = {}

export function Activity({ baby, events, now, types, quickMinutes, goalMin, timing, onGoal, onLog, onEdit, onManageTrackers }: Readonly<ActivityProps>) {
  const historyDays = timing?.activityHistoryDays ?? DEFAULT_TIMING_CONFIG.activityHistoryDays
  const recentCount = timing?.activityRecentCount ?? DEFAULT_TIMING_CONFIG.activityRecentCount
  const days = useMemo(() => activityDays(events, historyDays, now), [events, historyDays, now])
  const todayByType = days.at(-1)?.byType ?? NO_MINUTES
  const tummy = todayByType.tummy ?? 0
  const progressMax = Math.max(1, goalMin)
  const week = days.reduce((sum, d) => sum + d.totalMin, 0)
  const maxDay = Math.max(1, ...days.map((d) => d.totalMin))
  const recent = useMemo(() => events.filter((e) => e.kind === 'activity').slice(-recentCount).reverse(), [events, recentCount])
  const typesToday = types.filter((t) => t.id in todayByType)

  return (
    <div className="stack">
      <section className="card">
        <div className="card-head">
          <h3>
            <span className="round-icon sage small">
              <FaceIcon />
            </span>Tummy time today
          </h3>
          {tummy >= goalMin && goalMin > 0 && <Badge tone="sage">Goal met</Badge>}
        </div>
        <div className="goal-row">
          <span>
            <b>{formatMinutes(tummy)}</b> / {goalMin} min goal
          </span>
        </div>
        <progress className="progress" aria-label="Tummy time toward the daily goal" max={progressMax} value={Math.min(tummy, progressMax)} />
        <label className="row-field">
          <span>Daily goal (minutes)</span>
          <input
            inputMode="numeric"
            value={goalMin}
            aria-label="Daily tummy time goal in minutes"
            onChange={(e) => {
              const n = Math.round(Number(e.target.value))
              if (Number.isFinite(n) && n >= 0 && n <= 600) onGoal(n)
            }}
          />
        </label>
        <p className="muted small">Your own target. Ask your pediatrician what is right for {baby}'s age.</p>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Log now</h3>
          {onManageTrackers ? (
            <button type="button" className="chip-button" onClick={onManageTrackers}>
              Manage
            </button>
          ) : (
            <span className="muted small">One tap</span>
          )}
        </div>
        {types.map((t) => (
          <div key={t.id} className="row-field">
            <span>{t.label}</span>
            <span className="chips">
              {quickMinutes.map((m) => (
                <button key={m} type="button" className="chip" aria-label={`${t.label} ${m} minutes`} onClick={() => onLog({ kind: 'activity', at: Date.now(), type: t.id, durationMin: m })}>
                  {m}m
                </button>
              ))}
            </span>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="card-head">
          <h3>This week</h3>
          <Badge tone="lilac">{formatMinutes(week)} total</Badge>
        </div>
        <div className="bars" role="img" aria-label="Active minutes per day for the last 7 days">
          {days.map((d) => (
            <div key={d.day} className="bar-col">
              <div className="bar" style={{ height: `${(d.totalMin / maxDay) * 100}%` }}>
                <span className="bar-night" style={{ flexGrow: 1 }} />
              </div>
              <span className="bar-label">{new Date(d.day).toLocaleDateString([], { weekday: 'narrow' })}</span>
            </div>
          ))}
        </div>
        {typesToday.length > 0 && (
          <div className="kpis">
            {typesToday.map((t) => (
              <div key={t.id}>
                <small>{t.label}</small>
                <b>{formatMinutes(todayByType[t.id])}</b>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Recent</h3>
        </div>
        {recent.length === 0 ? (
          <p className="muted">Nothing logged yet. Tap a time above, or say "tummy time 5 min".</p>
        ) : (
          recent.map((e) =>
            e.kind === 'activity' ? (
              <div key={e.id} className="row-field">
                <span>
                  {activityLabel(types, e.type)}
                  {e.durationMin ? ` · ${e.durationMin}m` : ''}
                </span>
                <span className="muted small">
                  {new Date(e.at).toLocaleDateString([], { weekday: 'short' })} {clock(e.at)}
                </span>
                <button type="button" className="icon-button edit" aria-label={`Edit ${activityLabel(types, e.type)}`} onClick={() => onEdit([e])}>
                  <PencilIcon width={16} height={16} />
                </button>
              </div>
            ) : null,
          )
        )}
      </section>
    </div>
  )
}
