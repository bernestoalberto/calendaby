import { useMemo } from 'react'
import { activityLabel } from '../domain/activities'
import { activityDays } from '../domain/activity'
import { formatMinutes } from '../domain/summary'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import type { TrackerDef } from '../domain/trackerStore.model'
import { Badge } from './controls'
import { FaceIcon, PencilIcon } from './icons'
import { clock, eventDetail, eventHeading } from './kinds'
import type { ActivityProps } from './activity.model'

/** Stands in for a day with nothing logged, so lookups need no undefined checks. */
const NO_MINUTES: Readonly<Record<string, number>> = {}

function QuickTrackerRow({
  t,
  quickMinutes,
  onLog,
}: Readonly<{
  t: Pick<TrackerDef, 'id' | 'label' | 'measure' | 'unit' | 'quick'>
  quickMinutes: number[]
  onLog: ActivityProps['onLog']
}>) {
  if (t.measure === 'done') {
    return (
      <div className="row-field">
        <span>{t.label}</span>
        <span className="chips">
          <button
            type="button"
            className="chip"
            aria-label={`${t.label} done`}
            onClick={() => onLog({ kind: 'track', at: Date.now(), trackerId: t.id, label: t.label, measure: 'done', value: 1, unit: t.unit || undefined })}
          >
            Done
          </button>
        </span>
      </div>
    )
  }
  if (t.measure === 'minutes') {
    const mins = t.quick.length > 0 ? t.quick : quickMinutes
    return (
      <div className="row-field">
        <span>{t.label}</span>
        <span className="chips">
          {mins.map((m) => (
            <button key={m} type="button" className="chip" aria-label={`${t.label} ${m} minutes`} onClick={() => onLog({ kind: 'activity', at: Date.now(), type: t.id, durationMin: m })}>
              {m}m
            </button>
          ))}
        </span>
      </div>
    )
  }
  const defaultValues = t.measure === 'count' ? [1, 2, 3] : []
  const values = t.quick.length > 0 ? t.quick : defaultValues
  if (values.length === 0) return null
  const prefix = t.measure === 'count' ? '+' : ''
  const suffix = t.unit ? ` ${t.unit}` : ''
  return (
    <div className="row-field">
      <span>{t.label}</span>
      <span className="chips">
        {values.map((v) => (
          <button
            key={v}
            type="button"
            className="chip"
            aria-label={`${t.label} ${prefix}${v}${suffix}`}
            onClick={() => onLog({ kind: 'track', at: Date.now(), trackerId: t.id, label: t.label, measure: t.measure as 'count' | 'number', value: v, unit: t.unit || undefined })}
          >
            {prefix}
            {v}
            {suffix}
          </button>
        ))}
      </span>
    </div>
  )
}

function recentSuffix(e: ActivityProps['events'][number]): string {
  if (e.kind === 'activity') return e.durationMin ? ` · ${e.durationMin}m` : ''
  return ` · ${eventDetail(e, 'ml')}`
}

function RecentActivityRow({ e, types, onEdit }: Readonly<{ e: ActivityProps['events'][number]; types: ActivityProps['types']; onEdit: ActivityProps['onEdit'] }>) {
  if (e.kind !== 'activity' && e.kind !== 'track') return null
  const editLabel = e.kind === 'activity' ? activityLabel(types, e.type) : eventHeading(e, types)
  const suffix = recentSuffix(e)
  return (
    <div className="row-field">
      <span>
        {editLabel}
        {suffix}
      </span>
      <span className="muted small">
        {new Date(e.at).toLocaleDateString([], { weekday: 'short' })} {clock(e.at)}
      </span>
      <button type="button" className="icon-button edit" aria-label={`Edit ${editLabel}`} onClick={() => onEdit([e])}>
        <PencilIcon width={16} height={16} />
      </button>
    </div>
  )
}

export function Activity({ baby, events, now, types, trackers, quickMinutes, goalMin, timing, onGoal, onLog, onEdit, onManageTrackers }: Readonly<ActivityProps>) {
  const historyDays = timing?.activityHistoryDays ?? DEFAULT_TIMING_CONFIG.activityHistoryDays
  const recentCount = timing?.activityRecentCount ?? DEFAULT_TIMING_CONFIG.activityRecentCount
  const days = useMemo(() => activityDays(events, historyDays, now), [events, historyDays, now])
  const todayByType = days.at(-1)?.byType ?? NO_MINUTES
  const tummy = todayByType.tummy ?? 0
  const progressMax = Math.max(1, goalMin)
  const week = days.reduce((sum, d) => sum + d.totalMin, 0)
  const maxDay = Math.max(1, ...days.map((d) => d.totalMin))
  const recent = useMemo(() => events.filter((e) => e.kind === 'activity' || e.kind === 'track').slice(-recentCount).reverse(), [events, recentCount])
  const typesToday = types.filter((t) => t.id in todayByType)
  const quickRows = trackers
    ? trackers.filter((t) => t.state === 'active')
    : types.map((t) => ({ id: t.id, label: t.label, measure: 'minutes' as const, unit: '', quick: [] as number[] }))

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
        {quickRows.map((t) => (
          <QuickTrackerRow key={t.id} t={t} quickMinutes={quickMinutes} onLog={onLog} />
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
          recent.map((e) => <RecentActivityRow key={e.id} e={e} types={types} onEdit={onEdit} />)
        )}
      </section>
    </div>
  )
}
