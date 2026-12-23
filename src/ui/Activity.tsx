import { MEASURE } from '../domain/trackerSync.model'
import { useMemo, useState } from 'react'
import { activityLabel } from '../domain/activities'
import { activityDays, trackerDays } from '../domain/activity'
import type { TrackerDay } from '../domain/activity.model'
import { formatMinutes } from '../domain/summary'
import { DEFAULT_TIMING_CONFIG } from '../domain/timingConfig'
import type { TrackerDef } from '../domain/trackerStore.model'
import { formatTimerClock, trackerElapsedMs, trackerTimerKey } from '../domain/trackerTimers'
import { Badge, Segmented } from './controls'
import { FaceIcon, PencilIcon } from './icons'
import { clock, eventDetail, eventHeading } from './kinds'
import type { ActivityProps, RecentActivityRowProps } from './activity.model'
import { TemperatureBadge } from './TemperatureBadge'
import { tintProps, useTemperatureTint } from './temperatureLimitsContext'
import { TimerControls } from './TrackersCard'

/** Stands in for a day with nothing logged, so lookups need no undefined checks. */
const NO_MINUTES: Readonly<Record<string, number>> = {}

function QuickTrackerLabel({ label, alertMin, timerMs }: Readonly<{ label: string; alertMin?: number | null; timerMs?: number }>) {
  return (
    <span>
      {label}
      {alertMin ? <small className="muted"> · {alertMin}m alert</small> : null}
      {timerMs !== undefined && (
        <>
          {' '}
          <Badge tone="sage">{formatTimerClock(timerMs)}</Badge>
        </>
      )}
    </span>
  )
}

function QuickTrackerRow({
  t,
  quickMinutes,
  timerMs,
  onStart,
  onStop,
  onCancel,
  onLog,
}: Readonly<{
  t: Pick<TrackerDef, 'id' | 'label' | 'measure' | 'unit' | 'quick'> & { alertMin?: number | null }
  quickMinutes: number[]
  timerMs?: number
  onStart?: () => void
  onStop?: () => void
  onCancel?: () => void
  onLog: ActivityProps['onLog']
}>) {
  const temperatureTint = useTemperatureTint()
  if (t.measure === MEASURE.done) {
    return (
      <div className="row-field">
        <QuickTrackerLabel label={t.label} alertMin={t.alertMin} timerMs={timerMs} />
        <span className="chips">
          <TimerControls timerMs={timerMs} onStart={onStart} onStop={onStop} onCancel={onCancel} />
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
  if (t.measure === MEASURE.minutes) {
    const mins = t.quick.length > 0 ? t.quick : quickMinutes
    return (
      <div className="row-field">
        <QuickTrackerLabel label={t.label} alertMin={t.alertMin} timerMs={timerMs} />
        <span className="chips">
          <TimerControls timerMs={timerMs} onStart={onStart} onStop={onStop} onCancel={onCancel} />
          {mins.map((m) => (
            <button key={m} type="button" className="chip" aria-label={`${t.label} ${m} minutes`} onClick={() => onLog({ kind: 'activity', at: Date.now(), type: t.id, durationMin: m })}>
              {m}m
            </button>
          ))}
        </span>
      </div>
    )
  }
  const defaultValues = t.measure === MEASURE.count ? [1, 2, 3] : []
  const values = t.quick.length > 0 ? t.quick : defaultValues
  if (values.length === 0 && !onStart) return null
  const prefix = t.measure === MEASURE.count ? '+' : ''
  const suffix = t.unit ? ` ${t.unit}` : ''
  return (
    <div className="row-field">
      <QuickTrackerLabel label={t.label} alertMin={t.alertMin} timerMs={timerMs} />
      <span className="chips">
        <TimerControls timerMs={timerMs} onStart={onStart} onStop={onStop} onCancel={onCancel} />
        {values.map((v) => (
          <button
            key={v}
            type="button"
            className="chip"
            {...tintProps(temperatureTint({ trackerId: t.id, value: v, unit: t.unit }), `${t.label} ${prefix}${v}${suffix}`)}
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

function RecentActivityRow({ e, types, trackers, onEdit }: Readonly<RecentActivityRowProps>) {
  if (e.kind !== 'activity' && e.kind !== 'track') return null
  const editLabel = e.kind === 'activity' ? activityLabel(types, e.type) : eventHeading(e, types, trackers)
  const suffix = recentSuffix(e)
  return (
    <div className="row-field">
      <span>
        {editLabel}
        {suffix}
        {e.kind === 'track' && (
          <>
            {' '}
            <TemperatureBadge trackerId={e.trackerId} value={e.value} unit={e.unit} />
          </>
        )}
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

function formatGoalValue(value: number, measure: TrackerDef['measure'], unit: string): string {
  if (measure === MEASURE.minutes) return formatMinutes(value)
  return unit ? `${value} ${unit}` : String(value)
}

function CustomGoalCards({
  trackers,
  events,
  now,
}: Readonly<{
  trackers: readonly TrackerDef[]
  events: ActivityProps['events']
  now: number
}>) {
  const withGoal = trackers.filter((t) => t.id !== 'tummy' && t.state === 'active' && t.goal !== null && t.goal > 0 && (t.measure === MEASURE.minutes || t.measure === MEASURE.count))
  return (
    <>
      {withGoal.map((t) => {
        const goal = t.goal ?? 1
        const today = trackerDays(events, t, 1, now)[0]?.value ?? 0
        const goalUnit = t.measure === MEASURE.minutes ? 'min' : t.unit
        const goalText = goalUnit ? `${goal} ${goalUnit}` : String(goal)
        return (
          <section key={t.id} className="card">
            <div className="card-head">
              <h3>{t.label} today</h3>
              {today >= goal && <Badge tone="sage">Goal met</Badge>}
            </div>
            <div className="goal-row">
              <span>
                <b>{formatGoalValue(today, t.measure, t.unit)}</b> / {goalText} goal
              </span>
            </div>
            <progress className="progress" aria-label={`${t.label} toward the daily goal`} max={goal} value={Math.min(today, goal)} />
          </section>
        )
      })}
    </>
  )
}

function formatDayValue(d: TrackerDay, measure: TrackerDef['measure']): string {
  if (measure === MEASURE.done) return d.count > 0 ? 'Done' : '–'
  if (d.count === 0 && measure === MEASURE.number) return '–'
  if (measure === MEASURE.minutes) return d.value > 0 ? `${d.value}m` : '0'
  return String(d.value)
}

function weekBadgeText(tDays: readonly TrackerDay[], tracker: TrackerDef): string {
  if (tracker.measure === MEASURE.done) {
    const doneDays = tDays.filter((d) => d.count > 0).length
    return `${doneDays}/${tDays.length} days`
  }
  if (tracker.measure === MEASURE.number) {
    const latest = [...tDays].reverse().find((d) => d.count > 0)
    if (!latest) return 'No readings'
    const unit = latest.unit ? ` ${latest.unit}` : ''
    return `Latest: ${latest.value}${unit}`
  }
  const total = tDays.reduce((sum, d) => sum + d.value, 0)
  if (tracker.measure === MEASURE.minutes) return `${formatMinutes(total)} total`
  const unit = tracker.unit ? ` ${tracker.unit}` : ''
  return `${total}${unit} total`
}

function WeeklyHistoryCard({
  events,
  historyDays,
  now,
  days,
  typesToday,
  todayByType,
  trackers,
}: Readonly<{
  events: ActivityProps['events']
  historyDays: number
  now: number
  days: ReturnType<typeof activityDays>
  typesToday: ActivityProps['types']
  todayByType: Readonly<Record<string, number>>
  trackers: readonly TrackerDef[]
}>) {
  const [selectedId, setSelectedId] = useState('all')
  const activeTrackers = trackers.filter((t) => t.state === 'active')
  const selected = activeTrackers.find((t) => t.id === selectedId)

  const tDays = selected ? trackerDays(events, selected, historyDays, now) : []

  const bars = selected
    ? tDays.map((d) => ({ day: d.day, value: d.value, text: formatDayValue(d, selected.measure) }))
    : days.map((d) => ({ day: d.day, value: d.totalMin, text: d.totalMin > 0 ? `${d.totalMin}m` : '0' }))

  const maxDay = Math.max(1, ...bars.map((b) => b.value))
  const weekTotalMin = days.reduce((sum, d) => sum + d.totalMin, 0)
  const badgeText = selected ? weekBadgeText(tDays, selected) : `${formatMinutes(weekTotalMin)} total`
  const summaryLabel = bars
    .map((b) => `${new Date(b.day).toLocaleDateString([], { weekday: 'short' })}: ${b.text}`)
    .join(', ')

  return (
    <section className="card">
      <div className="card-head">
        <h3>This week</h3>
        <Badge tone="lilac">{badgeText}</Badge>
      </div>
      {activeTrackers.length > 0 && (
        <div className="tab-scroll">
          <Segmented
            variant="pills"
            label="Tracker history"
            options={[{ value: 'all', label: 'All minutes' }, ...activeTrackers.map((t) => ({ value: t.id, label: t.label }))]}
            value={selected ? selected.id : 'all'}
            onChange={setSelectedId}
          />
        </div>
      )}
      <div className="bars" role="img" aria-label={`${selected ? selected.label : 'Active minutes'} for the last ${historyDays} days: ${summaryLabel}`}>
        {bars.map((b) => (
          <div key={b.day} className="bar-col">
            <span className="bar-value">{b.text}</span>
            <div className="bar" style={{ height: `${(b.value / maxDay) * 100}%` }}>
              <span className="bar-night" style={{ flexGrow: 1 }} />
            </div>
            <span className="bar-label">{new Date(b.day).toLocaleDateString([], { weekday: 'narrow' })}</span>
          </div>
        ))}
      </div>
      {!selected && typesToday.length > 0 && (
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
  )
}

export function Activity({
  baby,
  events,
  now,
  types,
  trackers,
  trackerTimers = {},
  activeChildId = 'default',
  onStartTrackerTimer,
  onStopTrackerTimer,
  onCancelTrackerTimer,
  quickMinutes,
  goalMin,
  timing,
  asleep,
  onToggleSleep,
  onGoal,
  onLog,
  onEdit,
  onManageTrackers,
  onCustomize,
}: Readonly<ActivityProps>) {
  const historyDays = timing?.activityHistoryDays ?? DEFAULT_TIMING_CONFIG.activityHistoryDays
  const recentCount = timing?.activityRecentCount ?? DEFAULT_TIMING_CONFIG.activityRecentCount
  const days = useMemo(() => activityDays(events, historyDays, now), [events, historyDays, now])
  const todayByType = days.at(-1)?.byType ?? NO_MINUTES
  const tummy = todayByType.tummy ?? 0
  const progressMax = Math.max(1, goalMin)
  const recent = useMemo(() => events.filter((e) => e.kind === 'activity' || e.kind === 'track').slice(-recentCount).reverse(), [events, recentCount])
  const typesToday = types.filter((t) => t.id in todayByType)
  const activeTrackers = trackers ?? []
  const quickRows = trackers
    ? trackers.filter((t) => t.state === 'active')
    : types.map((t) => ({ id: t.id, label: t.label, measure: MEASURE.minutes, unit: '', quick: [] as number[] }))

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

      <CustomGoalCards trackers={activeTrackers} events={events} now={now} />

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
          {onCustomize && (
            <button type="button" className="chip-button" onClick={onCustomize}>
              Dashboard cards
            </button>
          )}
        </div>
        {asleep && (
          <output className="row-field">
            <span className="muted small">Baby is asleep — log Wake before recording active play.</span>
            {onToggleSleep && (
              <button type="button" className="chip" onClick={onToggleSleep}>
                Wake
              </button>
            )}
          </output>
        )}
        {quickRows.map((t) => {
          const full = activeTrackers.find((tr) => tr.id === t.id)
          return (
            <QuickTrackerRow
              key={t.id}
              t={t}
              quickMinutes={quickMinutes}
              timerMs={trackerElapsedMs(trackerTimers, trackerTimerKey(activeChildId, t.id), now)}
              onStart={full && onStartTrackerTimer ? () => onStartTrackerTimer(full.id) : undefined}
              onStop={full && onStopTrackerTimer ? () => onStopTrackerTimer(full) : undefined}
              onCancel={full && onCancelTrackerTimer ? () => onCancelTrackerTimer(full.id) : undefined}
              onLog={onLog}
            />
          )
        })}
      </section>

      <WeeklyHistoryCard
        events={events}
        historyDays={historyDays}
        now={now}
        days={days}
        typesToday={typesToday}
        todayByType={todayByType}
        trackers={activeTrackers}
      />

      <section className="card">
        <div className="card-head">
          <h3>Recent</h3>
        </div>
        {recent.length === 0 ? (
          <p className="muted">Nothing logged yet. Tap a time above, or say "tummy time 5 min".</p>
        ) : (
          recent.map((e) => <RecentActivityRow key={e.id} e={e} types={types} trackers={trackers} onEdit={onEdit} />)
        )}
      </section>
    </div>
  )
}
