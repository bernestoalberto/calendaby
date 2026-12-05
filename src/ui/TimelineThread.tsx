import type { BabyEvent } from '../domain/events'
import { isDaytime } from '../domain/schedule'
import { formatMinutes } from '../domain/summary'
import type { TrackerDef } from '../domain/trackerStore.model'
import { Badge } from './controls'
import { BottleIcon, BreastIcon, ClockIcon, DiaperIcon, FaceIcon, MoonIcon, NoteIcon, PencilIcon, PillIcon, PumpIcon, RulerIcon, SparkIcon, SunIcon, TrashIcon } from './icons'
import { clock, eventDetail, eventHeading } from './kinds'
import { duration } from './time'
import type { BreastSplitProps, EventItemProps, RowButtonProps, SleepItemProps, ThreadContext, ThreadProps, WakeChipProps } from './timelineItems.model'

const ICON = 18
const SMALL_ICON = 16
const CHIP_ICON = 14

const problemFor = (issues: ThreadContext['issues'], ids: string[]) => issues.find((i) => i.eventIds.some((id) => ids.includes(id)))

/** The Timeline's list of sleeps, wake windows and entries. */
export function Thread({ items, ctx }: Readonly<ThreadProps>) {
  return (
    <ol className="thread">
      {items.map((i) => {
        if (i.type === 'wake') return <WakeChip key={`w${i.at}`} minutes={i.minutes} />
        if (i.type === 'sleep') return <SleepItem key={`s${i.start}`} item={i} ctx={ctx} />
        return <EventItem key={i.event.id} event={i.event} ctx={ctx} />
      })}
    </ol>
  )
}

function WakeChip({ minutes }: Readonly<WakeChipProps>) {
  return (
    <li className="thread-chip">
      <span className="thread-dot small" />
      <span className="wake-chip">
        <ClockIcon width={CHIP_ICON} height={CHIP_ICON} /> Wake window: {formatMinutes(minutes)}
      </span>
    </li>
  )
}

function SleepItem({ item, ctx }: Readonly<SleepItemProps>) {
  const { start, end, events } = item
  const night = !isDaytime(start, ctx.schedule)
  const note = events.find((e) => e.note)?.note
  const problem = problemFor(ctx.issues, events.map((e) => e.id))
  return (
    <li className="thread-item">
      <span className="thread-dot sleep">
        <MoonIcon width={ICON} height={ICON} />
      </span>
      <div className="card event">
        <div className="event-head">
          <h4>
            {night ? 'Night Sleep' : 'Nap'} {end === undefined ? <Badge tone="sage">Sleeping</Badge> : <Badge tone="lilac">{duration(end - start)}</Badge>}
          </h4>
          <time>{clock(start)}</time>
        </div>
        <p>{end === undefined ? `${ctx.baby} has been asleep for ${duration(ctx.now - start)}` : `Woke at ${clock(end)}`}</p>
        {note && <p className="event-note">{note}</p>}
        {problem && <p className="warning">{problem.message}</p>}
        {events.length > 0 && <EditButton label="Edit this sleep" onClick={() => ctx.onEdit(events)} />}
        <DeleteButton label="Delete this sleep" onClick={() => ctx.onDelete(events)} />
      </div>
    </li>
  )
}

function BreastSplit({ event }: Readonly<BreastSplitProps>) {
  if (event.kind !== 'feed' || event.method !== 'breast' || !(event.leftMin || event.rightMin)) return null
  return (
    <div className="split">
      <span>
        <b>L</b> Left side {event.leftMin ?? 0} mins
      </span>
      <span>
        <b>R</b> Right side {event.rightMin ?? 0} mins
      </span>
    </div>
  )
}

function EventItem({ event: e, ctx }: Readonly<EventItemProps>) {
  const heading = eventHeading(e, ctx.activityTypes)
  const problem = problemFor(ctx.issues, [e.id])
  const isNote = e.kind === 'note'
  const dot = trackerDot(e, ctx.trackers)
  return (
    <li className="thread-item">
      <span className={`thread-dot ${e.kind}`} style={dot.color ? { background: dot.color, color: '#fff' } : undefined}>
        {dot.icon}
      </span>
      <div className="card event">
        <div className="event-head">
          <h4>{heading}</h4>
          <time>{clock(e.at)}</time>
        </div>
        {!isNote && <p>{eventDetail(e, ctx.unit)}</p>}
        {problem && <p className="warning">{problem.message}</p>}
        <BreastSplit event={e} />
        {e.note && <p className={isNote ? '' : 'event-note'}>{e.note}</p>}
        <p className="by">
          {ctx.caregiverPhoto && e.loggedBy === ctx.caregiver && <img className="by-avatar" src={ctx.caregiverPhoto} alt="" />}
          by {e.loggedBy}
        </p>
        <EditButton label={`Edit ${heading}`} onClick={() => ctx.onEdit([e])} />
        <DeleteButton label={`Delete ${heading}`} onClick={() => ctx.onDelete([e])} />
      </div>
    </li>
  )
}

const TRACKER_ICONS: Record<string, (p: { width: number; height: number }) => React.JSX.Element> = {
  face: (p) => <FaceIcon {...p} />,
  sun: (p) => <SunIcon {...p} />,
  moon: (p) => <MoonIcon {...p} />,
  bottle: (p) => <BottleIcon {...p} />,
  diaper: (p) => <DiaperIcon {...p} />,
  pill: (p) => <PillIcon {...p} />,
  ruler: (p) => <RulerIcon {...p} />,
  spark: (p) => <SparkIcon {...p} />,
  clock: (p) => <ClockIcon {...p} />,
}

const TRACKER_COLOR_HEX: Record<string, string> = {
  sage: '#4d8b6f',
  lilac: '#7c5cbf',
  oat: '#c88a36',
  feed: '#2e8b57',
  sleep: '#4a6fa5',
  diaper: '#687385',
}

function resolveTrackerColor(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  if (raw in TRACKER_COLOR_HEX) return TRACKER_COLOR_HEX[raw]
  return raw.startsWith('#') ? raw : undefined
}

function trackerDot(e: BabyEvent, trackers?: TrackerDef[]): { icon: React.JSX.Element; color?: string } {
  if (e.kind !== 'activity' && e.kind !== 'track') return { icon: kindIcon(e) }
  const id = e.kind === 'activity' ? e.type : e.trackerId
  const tracker = trackers?.find((t) => t.id === id)
  const Icon = tracker ? TRACKER_ICONS[tracker.icon] : undefined
  return { icon: Icon ? Icon({ width: ICON, height: ICON }) : <FaceIcon width={ICON} height={ICON} />, color: resolveTrackerColor(tracker?.color) }
}

function kindIcon(e: BabyEvent) {
  switch (e.kind) {
    case 'feed':
      return e.method === 'breast' ? <BreastIcon width={ICON} height={ICON} /> : <BottleIcon width={ICON} height={ICON} />
    case 'diaper':
      return <DiaperIcon width={ICON} height={ICON} />
    case 'med':
      return <PillIcon width={ICON} height={ICON} />
    case 'activity':
    case 'track':
      return <FaceIcon width={ICON} height={ICON} />
    case 'pump':
      return <PumpIcon width={ICON} height={ICON} />
    case 'measure':
      return <RulerIcon width={ICON} height={ICON} />
    default:
      return <NoteIcon width={ICON} height={ICON} />
  }
}

function EditButton({ label, onClick }: Readonly<RowButtonProps>) {
  return (
    <button type="button" className="icon-button edit" aria-label={label} onClick={onClick}>
      <PencilIcon width={SMALL_ICON} height={SMALL_ICON} />
    </button>
  )
}

function DeleteButton({ label, onClick }: Readonly<RowButtonProps>) {
  return (
    <button type="button" className="icon-button delete" aria-label={label} onClick={onClick}>
      <TrashIcon width={SMALL_ICON} height={SMALL_ICON} />
    </button>
  )
}
