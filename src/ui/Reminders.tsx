import { useId, useState, useSyncExternalStore, type SyntheticEvent } from 'react'
import { REMINDER_SLOTS, REMINDER_TEXT_MAX } from '../domain/reminders'
import type { SaveCheck } from '../domain/reminders.model'
import { REMINDER_LIMIT_REACHED } from '../state/reminders'
import { Sheet } from './controls'
import { blankForm, draftOf, formOf, isDone, repeatSummary, toggleDay, WEEKDAYS } from './reminderDrafts'
import type { ReminderForm, ReminderRowProps, ReminderSheetProps, RemindersProps, RepeatFieldsProps, RepeatKind } from './reminderDrafts.model'

const TITLE_NEW = 'New reminder'
const TITLE_EDIT = 'Edit reminder'
const DENIED_MESSAGE = 'Allow notifications in your device or browser settings to turn this on.'
const MASTER_OFF_MESSAGE = 'Your reminders ring only when Smart Reminders is on.'
const ALERTS_HINT = 'Nap and feed alerts are separate: turn them on in the Notifications group of toggles.'
const DONE_LABEL = 'Done'
const REPEAT_LABELS: Readonly<Record<RepeatKind, string>> = { once: 'Once', daily: 'Daily', weekdays: 'Weekdays' }

function RepeatFields({ form, onChange }: Readonly<RepeatFieldsProps>) {
  const dateId = useId()
  if (form.kind === 'once') {
    return (
      <label className="field" htmlFor={dateId}>
        <span className="field-label">Date</span>
        <input id={dateId} type="date" required value={form.date} onChange={(e) => onChange({ ...form, date: e.target.value })} />
      </label>
    )
  }
  if (form.kind === 'daily') return null
  return (
    <fieldset className="reminder-days">
      <legend className="field-label">Days</legend>
      {WEEKDAYS.map((w) => (
        <label key={w.day} className="reminder-day">
          <input type="checkbox" checked={form.days.includes(w.day)} onChange={() => onChange({ ...form, days: toggleDay(form.days, w.day) })} />
          {w.label}
        </label>
      ))}
    </fieldset>
  )
}

function ReminderSheet(props: Readonly<ReminderSheetProps>) {
  const [form, setForm] = useState(props.initial)
  const [reason, setReason] = useState<string>()
  const [busy, setBusy] = useState(false)
  const formId = useId()
  const textId = useId()
  const timeId = useId()
  const repeatId = useId()
  const reasonId = useId()

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    const failed = await props.onSave(form)
    setBusy(false)
    if (failed) setReason(failed)
    else props.onClose()
  }

  const footer = (
    <button type="submit" form={formId} className="pill primary wide" disabled={busy}>
      Save reminder
    </button>
  )
  return (
    <Sheet title={form.slot === undefined ? TITLE_NEW : TITLE_EDIT} onClose={props.onClose} footer={footer}>
      <form id={formId} className="reminder-form" onSubmit={(e) => void submit(e)} aria-describedby={reason ? reasonId : undefined}>
        <label className="field" htmlFor={textId}>
          <span className="field-label">Reminder (up to {REMINDER_TEXT_MAX} characters)</span>
          <input id={textId} required maxLength={REMINDER_TEXT_MAX} value={form.text} enterKeyHint="done" onChange={(e) => setForm({ ...form, text: e.target.value })} />
        </label>
        <label className="field" htmlFor={timeId}>
          <span className="field-label">Time</span>
          <input id={timeId} type="time" required value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} />
        </label>
        <label className="field" htmlFor={repeatId}>
          <span className="field-label">Repeat</span>
          <select id={repeatId} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as RepeatKind })}>
            {Object.entries(REPEAT_LABELS).map(([kind, label]) => (
              <option key={kind} value={kind}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <RepeatFields form={form} onChange={setForm} />
        {reason && (
          <p id={reasonId} role="alert" className="reminder-reason">
            {reason}
          </p>
        )}
      </form>
    </Sheet>
  )
}

function ReminderRow(props: Readonly<ReminderRowProps>) {
  const r = props.reminder
  return (
    <li className="reminder-row">
      <div className="reminder-main">
        <strong>{r.text}</strong>
        <span className="muted">
          {r.time} · {repeatSummary(r)}
          {isDone(r, props.now) ? ` · ${DONE_LABEL}` : ''}
        </span>
      </div>
      <label className="reminder-toggle">
        <input type="checkbox" checked={r.enabled} onChange={props.onToggle} aria-label={`${r.text} on`} /> On
      </label>
      <button type="button" className="link strong" onClick={props.onEdit} aria-label={`Edit ${r.text}`}>
        Edit
      </button>
      <button type="button" className="link" onClick={props.onDelete} aria-label={`Delete ${r.text}`}>
        Delete
      </button>
    </li>
  )
}

/** The parent's own reminders inside the Smart Reminders card: list, switch, edit, delete and add. */
export function Reminders(props: Readonly<RemindersProps>) {
  const list = useSyncExternalStore(props.state.subscribe, () => props.state.getSnapshot().reminderList)
  const [editing, setEditing] = useState<ReminderForm>()
  const [reason, setReason] = useState<string>()
  const full = list.length >= REMINDER_SLOTS

  async function save(form: ReminderForm): Promise<string | undefined> {
    const result = await props.actions.save(draftOf(form))
    return result.ok ? undefined : result.reason
  }
  async function run(action: Promise<SaveCheck>) {
    const result = await action
    setReason(result.ok ? undefined : result.reason)
  }

  return (
    <div className="reminders">
      <h4>Your reminders</h4>
      {props.accessDenied && <p className="muted">{DENIED_MESSAGE}</p>}
      {!props.masterOn && <p className="muted">{MASTER_OFF_MESSAGE}</p>}
      <ul className="reminder-list">
        {list.map((r) => (
          <ReminderRow
            key={r.slot}
            reminder={r}
            now={props.now}
            onToggle={() => void run(props.actions.save({ ...draftOf(formOf(r, props.now)), enabled: !r.enabled }))}
            onEdit={() => setEditing(formOf(r, props.now))}
            onDelete={() => void run(props.actions.remove(r.slot))}
          />
        ))}
      </ul>
      {reason && (
        <p role="alert" className="reminder-reason">
          {reason}
        </p>
      )}
      {full && <p className="muted">{REMINDER_LIMIT_REACHED}</p>}
      <button type="button" className="pill quiet wide" disabled={full} onClick={() => setEditing(blankForm(props.now))}>
        Add a reminder
      </button>
      <p className="muted">{ALERTS_HINT}</p>
      {editing && <ReminderSheet initial={editing} onSave={save} onClose={() => setEditing(undefined)} />}
    </div>
  )
}
