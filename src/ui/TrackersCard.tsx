import { trackerDays } from '../domain/activity'
import type { DraftEvent } from '../domain/events'
import { dayFraction, metricClass, progressTone } from '../domain/metricTone'
import { formatMinutes } from '../domain/summary'
import type { TrackerDef } from '../domain/trackerStore.model'
import { formatTimerClock, trackerElapsedMs, trackerTimerKey } from '../domain/trackerTimers'
import { Badge } from './controls'
import { FaceIcon } from './icons'
import { useSection } from './themeContext'
import type { TrackersCardProps } from './today.model'
import { TodayCard } from './TodayCard'

function todaySummaryText(t: TrackerDef, events: TrackersCardProps['events'], now: number): string {
  const day = trackerDays(events ?? [], t, 1, now)[0]
  if (!day || day.count === 0) return 'None today'
  if (t.measure === 'done') return 'Done today'
  if (t.measure === 'minutes') return formatMinutes(day.value)
  const unit = day.unit ? ` ${day.unit}` : ''
  return `${day.value}${unit}`
}

function quickChips(t: TrackerDef): readonly number[] {
  if (t.quick.length > 0) return t.quick
  if (t.measure === 'minutes') return [5, 10, 15]
  if (t.measure === 'count') return [1]
  return []
}

function quickDraft(t: TrackerDef, value: number): DraftEvent {
  if (t.measure === 'minutes') {
    return { kind: 'activity', at: Date.now(), type: t.id, durationMin: value }
  }
  const measure = t.measure === 'done' ? 'done' : t.measure
  return {
    kind: 'track',
    at: Date.now(),
    trackerId: t.id,
    label: t.label,
    measure,
    value,
    unit: t.unit || undefined,
  }
}

export function TimerControls({
  timerMs,
  onStart,
  onStop,
  onCancel,
}: Readonly<{
  timerMs: number | undefined
  onStart?: () => void
  onStop?: () => void
  onCancel?: () => void
}>) {
  if (!onStart || !onStop) return null
  if (timerMs === undefined) {
    return (
      <button type="button" className="chip" onClick={onStart}>
        Start
      </button>
    )
  }
  return (
    <>
      <button type="button" className="chip on" onClick={onStop}>
        Stop
      </button>
      {onCancel && (
        <button type="button" className="chip" onClick={onCancel}>
          Cancel
        </button>
      )}
    </>
  )
}

function PinnedTrackerRow({
  t,
  events,
  now,
  elapsed,
  timerMs,
  onStart,
  onStop,
  onCancel,
  onQuickLog,
}: Readonly<{
  t: TrackerDef
  events: TrackersCardProps['events']
  now: number
  elapsed: number
  timerMs: number | undefined
  onStart?: () => void
  onStop?: () => void
  onCancel?: () => void
  onQuickLog: TrackersCardProps['onQuickLog']
}>) {
  const day = trackerDays(events ?? [], t, 1, now)[0]
  const summary = todaySummaryText(t, events, now)
  const chips = quickChips(t)
  const unitSuffix = t.unit ? ` ${t.unit}` : ''
  let toneClass: string | undefined
  if (t.measure === 'done') toneClass = metricClass(day?.count ? 'good' : 'warn')
  else if (t.goal) toneClass = metricClass(progressTone(day?.value ?? 0, t.goal, elapsed))

  return (
    <div className="pinned-tracker">
      <div className="pinned-tracker-head">
        <span className="pinned-tracker-name">
          {t.label}
          {t.alertMin ? <small className="muted"> · {t.alertMin}m alert</small> : null}
        </span>
        <span className={toneClass ? `pinned-tracker-val ${toneClass}` : 'pinned-tracker-val muted'}>{summary}</span>
        {timerMs !== undefined && <Badge tone="sage">{formatTimerClock(timerMs)}</Badge>}
      </div>
      {onQuickLog && (
        <div className="quick-inline">
          <TimerControls timerMs={timerMs} onStart={onStart} onStop={onStop} onCancel={onCancel} />
          {t.measure === 'done' ? (
            <button type="button" className="chip" aria-label={`Log ${t.label} done`} onClick={() => onQuickLog(quickDraft(t, 1))}>
              Done
            </button>
          ) : (
            chips.map((v) => {
              const prefix = t.measure === 'count' ? '+' : ''
              const suffix = t.measure === 'minutes' ? 'm' : unitSuffix
              return (
                <button
                  key={v}
                  type="button"
                  className="chip"
                  aria-label={`Log ${t.label} ${prefix}${v}${suffix}`}
                  onClick={() => onQuickLog(quickDraft(t, v))}
                >
                  {prefix}
                  {v}
                  {suffix}
                </button>
              )
            })
          )}
        </div>
      )}
    </div>
  )
}

export function TrackersCard({
  now,
  schedule,
  trackers,
  trackerTimers = {},
  activeChildId = 'default',
  onStartTrackerTimer,
  onStopTrackerTimer,
  onCancelTrackerTimer,
  events,
  onQuickLog,
  onOpenActivity,
}: Readonly<TrackersCardProps>) {
  const sec = useSection('last')
  const pinned = (trackers ?? []).filter((t) => t.state === 'active' && t.pinned)
  const elapsed = dayFraction(now, schedule)

  return (
    <TodayCard
      tone="sage"
      icon={<FaceIcon />}
      title="Pinned trackers"
      className="last sage"
      section={sec}
      actions={[onOpenActivity ? { label: 'All trackers', onClick: onOpenActivity } : false]}
    >
      {pinned.length === 0 ? (
        <p className="muted small">No pinned trackers yet. Pin one in All trackers to log or time it here.</p>
      ) : (
        <div className="stack-sm">
          {pinned.map((t) => (
            <PinnedTrackerRow
              key={t.id}
              t={t}
              events={events}
              now={now}
              elapsed={elapsed}
              timerMs={trackerElapsedMs(trackerTimers, trackerTimerKey(activeChildId, t.id), now)}
              onStart={onStartTrackerTimer ? () => onStartTrackerTimer(t.id) : undefined}
              onStop={onStopTrackerTimer ? () => onStopTrackerTimer(t) : undefined}
              onCancel={onCancelTrackerTimer ? () => onCancelTrackerTimer(t.id) : undefined}
              onQuickLog={onQuickLog}
            />
          ))}
        </div>
      )}
    </TodayCard>
  )
}
