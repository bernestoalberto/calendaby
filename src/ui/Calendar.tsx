import { useCallback, useState } from 'react'
import { isBabyVisit, visitWho } from '../domain/appointments'
import type { AppointmentWho } from '../domain/appointments.model'
import type { VisitPrep } from '../domain/visitPrep'
import type { AppointmentRowProps, CalendarProps, ConnectCardProps, EventRowProps, PendingRowProps, VisitRowProps, WhoBadgeProps } from './calendar.model'
import { Badge } from './controls'
import { CheckIcon, CloseIcon } from './icons'
import type { VisitTarget } from './visitNoteDraft.model'
import { VisitNotes } from './VisitNotes'
import { WiderSearch } from './WiderSearch'

/** The screen's name. The internal tab id stays `calendar`; Google events keep their "Calendar" badge. */
const PAGE_TITLE = 'Appointments'
const EMAIL_SOURCE = 'From your email'
const NOTHING_TEXT = 'Nothing in the next two weeks.'
const ONLY_OTHER_TEXT = 'No health appointments in the next two weeks. See Other events below.'
const WHO_BADGES: Readonly<Record<AppointmentWho, string>> = { baby: 'Baby', caregiver: 'Caregiver', unknown: 'Health' }

function when(item: { startsAt?: number; allDay?: boolean }, now: number): string {
  if (item.startsAt === undefined) return 'No time found'
  const d = new Date(item.startsAt)
  const today = new Date(now).toDateString() === d.toDateString()
  const day = today ? 'Today' : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  return item.allDay ? day : `${day}, ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
}

function Prep({ info }: Readonly<{ info: VisitPrep | undefined }>) {
  if (!info || (info.expect.length === 0 && info.plan.length === 0)) return null
  return (
    <details className="prep">
      <summary>What to expect</summary>
      {info.expect.map((l) => (
        <p key={l.text}>
          {l.text}{' '}
          <small className="muted">
            <a href={l.source.url} target="_blank" rel="noreferrer">
              {l.source.org}
            </a>
          </small>
        </p>
      ))}
      {info.plan.map((t) => (
        <p key={t} className="muted">
          {t}
        </p>
      ))}
    </details>
  )
}

function VisitRow({ item, now, prep, source, end, children }: Readonly<VisitRowProps>) {
  return (
    <div className="card-foot">
      <div>
        <b>{item.title}</b>
        <p className="muted">
          {when(item, now)}
          {item.provider ? ` • ${item.provider}` : ''}
          {source ? ` • ${source}` : ''}
        </p>
        {item.clash && <p className="warning">{item.clash}</p>}
        <Prep info={prep} />
        {children}
      </div>
      {end}
    </div>
  )
}

function WhoBadge({ visit }: Readonly<WhoBadgeProps>) {
  return <Badge tone="lilac">{WHO_BADGES[visitWho(visit)]}</Badge>
}

/** An appointment found in email, waiting for the parent's decision; one with no time can only be dismissed. */
function PendingRow({ item, onDecide, ...row }: Readonly<PendingRowProps>) {
  const end = (
    <div>
      {item.startsAt !== undefined && (
        <button type="button" className="icon-button" aria-label={`Confirm ${item.title}`} onClick={() => onDecide(item.id, 'confirmed')}>
          <CheckIcon />
        </button>
      )}
      <button type="button" className="icon-button" aria-label={`Dismiss ${item.title}`} onClick={() => onDecide(item.id, 'dismissed')}>
        <CloseIcon />
      </button>
    </div>
  )
  return (
    <VisitRow {...row} item={item} end={end}>
      <WhoBadge visit={item} />
    </VisitRow>
  )
}

function EventRow(row: Readonly<EventRowProps>) {
  return <VisitRow {...row} end={<Badge tone="sage">Calendar</Badge>} />
}

/** Notes are shared with the household, so only the baby's visits offer one. */
function AppointmentRow({ item, onAddNote, ...row }: Readonly<AppointmentRowProps>) {
  return (
    <VisitRow {...row} item={item} end={<WhoBadge visit={item} />}>
      {isBabyVisit(item) && (
        <button type="button" className="pill quiet" aria-label={`Add note for ${item.title}`} onClick={() => onAddNote({ id: item.id, title: item.title })}>
          Add note
        </button>
      )}
    </VisitRow>
  )
}

function PageTitle() {
  return (
    <h2 className="page-title" data-tour="health-filter">
      {PAGE_TITLE}
    </h2>
  )
}

function ConnectCard({ busy, onConnectGoogle }: Readonly<ConnectCardProps>) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>Connect Gmail &amp; Calendar</h3>
      </div>
      <p className="muted">
        Allow read-only access to Gmail and Google Calendar so Calendaby can find doctor appointments and show your schedule.
      </p>
      <button type="button" className="pill" disabled={busy} onClick={onConnectGoogle}>
        {busy ? 'Connecting…' : 'Connect Gmail'}
      </button>
    </section>
  )
}

export function Calendar(p: Readonly<CalendarProps>) {
  const { pending, agenda, hiddenPending, hiddenEvents } = p.visits
  const hiddenCount = hiddenPending.length + hiddenEvents.length
  const [noteFor, setNoteFor] = useState<VisitTarget>()
  const clearNoteFor = useCallback(() => setNoteFor(undefined), [])
  const notes = (
    <VisitNotes
      key={p.childId}
      notes={p.visitNotes}
      onSave={p.onSaveVisitNote}
      startFor={noteFor}
      onStarted={clearNoteFor}
      requestFollowUps={p.requestFollowUps}
      onAddReminder={p.onAddReminder}
      reminderRing={p.reminderRing}
    />
  )
  if (!p.signedIn) {
    return (
      <div className="stack">
        <PageTitle />
        <p className="muted">Sign in with Google to see doctor appointments and your calendar here.</p>
        {notes}
      </div>
    )
  }
  const needsGoogle = p.onConnectGoogle !== undefined && !p.googleConnected
  return (
    <div className="stack">
      <div className="card-head">
        <PageTitle />
        {!needsGoogle && (
          <button type="button" className="pill quiet" disabled={p.busy} onClick={p.onSync}>
            {p.busy ? 'Syncing…' : 'Sync Gmail'}
          </button>
        )}
      </div>
      {needsGoogle && <ConnectCard busy={p.busy} onConnectGoogle={p.onConnectGoogle} />}
      {p.googleConnected && <WiderSearch key={p.accountKey} onGranted={p.onSync} />}
      {p.error && (
        <div className="card-foot">
          <p className="warning">{p.error}</p>
          {!needsGoogle && p.onConnectGoogle && (
            <button type="button" className="pill quiet" disabled={p.busy} onClick={p.onConnectGoogle}>
              Reconnect Gmail
            </button>
          )}
        </div>
      )}

      {pending.length > 0 && (
        <section className="card">
          <div className="card-head">
            <h3>Found in your email</h3>
          </div>
          {pending.map((a) => (
            <PendingRow key={a.id} item={a} now={p.now} prep={p.prep[a.id]} onDecide={p.onDecide} />
          ))}
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <h3>Coming up</h3>
        </div>
        {agenda.length === 0 && <p className="muted">{hiddenCount > 0 ? ONLY_OTHER_TEXT : NOTHING_TEXT}</p>}
        {agenda.map((i) =>
          i.source === 'appointment' ? (
            <AppointmentRow key={i.id} item={i} now={p.now} prep={p.prep[i.id]} onAddNote={setNoteFor} />
          ) : (
            <EventRow key={i.id} item={i} now={p.now} />
          ),
        )}
      </section>

      {hiddenCount > 0 && (
        <details className="card other-events">
          <summary>{`Other events (${hiddenCount})`}</summary>
          {hiddenPending.map((a) => (
            <PendingRow key={a.id} item={a} now={p.now} prep={p.prep[a.id]} source={EMAIL_SOURCE} onDecide={p.onDecide} />
          ))}
          {hiddenEvents.map((i) => (
            <EventRow key={i.id} item={i} now={p.now} />
          ))}
        </details>
      )}
      {notes}
    </div>
  )
}
