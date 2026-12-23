import { MEASURE } from '../domain/trackerSync.model'
import { trackerDays } from '../domain/activity'
import type { DraftEvent } from '../domain/events'
import { dayFraction, metricClass, progressTone } from '../domain/metricTone'
import { TEMPERATURE_TRACKER_ID } from '../domain/temperature'
import { quickChips, trackerDraft } from '../domain/trackerQuickDraft'
import { trackerTodayText } from '../domain/trackerSummary'
import type { TrackerDef } from '../domain/trackerStore.model'
import { formatTimerClock, trackerElapsedMs, trackerTimerKey } from '../domain/trackerTimers'
import { Badge } from './controls'
import { FaceIcon } from './icons'
import { useSection } from './themeContext'
import { TemperatureBadge } from './TemperatureBadge'
import type { PinnedRowProps, TemperatureRowProps, TrackersCardProps } from './today.model'
import { TodayCard } from './TodayCard'

const quickDraft = (t: TrackerDef, value: number): DraftEvent => trackerDraft(t, value, Date.now())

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

/** Temperature on Today: the latest reading with its band, and one button to the Log form, which has the quick picks. */
function TemperatureRow({ t, events, now, onLogReading }: Readonly<TemperatureRowProps>) {
  const day = trackerDays(events ?? [], t, 1, now)[0]
  const hasReading = day !== undefined && day.count > 0
  return (
    <div className="pinned-tracker">
      <div className="pinned-tracker-head">
        <span className="pinned-tracker-name">{t.label}</span>
        <span className="pinned-tracker-reading">
          <span className={hasReading ? 'pinned-tracker-val' : 'pinned-tracker-val muted'}>{trackerTodayText(t, events, now)}</span>
          {hasReading && <TemperatureBadge trackerId={t.id} value={day.value} unit={day.unit} />}
        </span>
      </div>
      {onLogReading && (
        <button type="button" className="pill quiet wide" aria-label={`+ Log reading for ${t.label}`} onClick={() => onLogReading(t.id)}>
          + Log reading
        </button>
      )}
    </div>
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
  const summary = trackerTodayText(t, events, now)
  const chips = quickChips(t)
  const unitSuffix = t.unit ? ` ${t.unit}` : ''
  let toneClass: string | undefined
  if (t.measure === MEASURE.done) toneClass = metricClass(day?.count ? 'good' : 'warn')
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
          {t.measure === MEASURE.done ? (
            <button type="button" className="chip" aria-label={`Log ${t.label} done`} onClick={() => onQuickLog(quickDraft(t, 1))}>
              Done
            </button>
          ) : (
            chips.map((v) => {
              const prefix = t.measure === MEASURE.count ? '+' : ''
              const suffix = t.measure === MEASURE.minutes ? 'm' : unitSuffix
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

/** Temperature has a row of its own; every other tracker gets its timer and quick picks. */
function PinnedRow({ t, card, elapsed }: Readonly<PinnedRowProps>) {
  const { now, events, trackerTimers = {}, activeChildId = 'default', onStartTrackerTimer, onStopTrackerTimer, onCancelTrackerTimer } = card
  if (t.id === TEMPERATURE_TRACKER_ID) return <TemperatureRow t={t} events={events} now={now} onLogReading={card.onLogReading} />
  return (
    <PinnedTrackerRow
      t={t}
      events={events}
      now={now}
      elapsed={elapsed}
      timerMs={trackerElapsedMs(trackerTimers, trackerTimerKey(activeChildId, t.id), now)}
      onStart={onStartTrackerTimer ? () => onStartTrackerTimer(t.id) : undefined}
      onStop={onStopTrackerTimer ? () => onStopTrackerTimer(t) : undefined}
      onCancel={onCancelTrackerTimer ? () => onCancelTrackerTimer(t.id) : undefined}
      onQuickLog={card.onQuickLog}
    />
  )
}

export function TrackersCard(card: Readonly<TrackersCardProps>) {
  const { now, schedule, trackers, onOpenActivity } = card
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
            <PinnedRow key={t.id} t={t} card={card} elapsed={elapsed} />
          ))}
        </div>
      )}
    </TodayCard>
  )
}
