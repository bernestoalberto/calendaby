import { useState } from 'react'
import type { ActivityType } from '../domain/activities'
import type { BabyEvent } from '../domain/events'
import { resolveWhen, type When } from '../domain/when'
import { sleepLengthWarning } from '../domain/sleepWhen'
import { useFeedMax } from './feedMaxContext'
import { Sheet, SleepWarning } from './controls'
import { editDrafts, editedSleep, editForm } from './editDrafts'
import type { EditForm, EventEdit, SaveButtonProps, SleepPartner, SleepSpan } from './editDrafts.model'
import { EditFields } from './EditFields'
import { eventHeading } from './kinds'
import type { TrackerNames } from './kinds.model'
import type { Unit } from './time'
import { WhenField } from './WhenField'

export type { EventEdit }

interface Props {
  /** One entry, or the start and end of a sleep. */
  events: BabyEvent[]
  now: number
  unit: Unit
  types: ActivityType[]
  /** Tracker definitions, so a renamed tracker's entry is titled by its current name. */
  trackers?: TrackerNames
  /** The other half of the sleep, when only one half is being edited. */
  partner?: SleepPartner
  /** The one entry is the start of the sleep running now. */
  running?: boolean
  limitH: number
  onSave: (edits: EventEdit[]) => Promise<string | undefined>
  onClose: () => void
}

function timeLabel(e: BabyEvent, both: boolean): string {
  if (e.kind !== 'sleep') return 'Time'
  return both && e.phase === 'end' ? 'Woke up' : 'Fell asleep'
}

function editSubject(events: BabyEvent[], types: ActivityType[], trackers: TrackerNames): string {
  const [first] = events
  return events.length > 1 || first.kind === 'sleep' ? 'sleep' : eventHeading(first, types, trackers).toLowerCase()
}

/** No length warning while something else blocks the save. */
function editWarning(checked: EventEdit[] | string, span: SleepSpan, limitH: number): string | undefined {
  return typeof checked === 'string' ? undefined : sleepLengthWarning(span.start, span.end, limitH)
}

function SaveButton({ saving, blocked, warned, onSave }: Readonly<SaveButtonProps>) {
  const label = warned ? 'Save anyway' : 'Save changes'
  return (
    <button type="button" className="pill primary wide tall" disabled={saving || blocked} onClick={onSave}>
      {saving ? 'Saving…' : label}
    </button>
  )
}

/** One time field for the entry, or one for each half of a sleep. */
function EditTimes({ events, whens, times, now, onChange }: Readonly<{ events: BabyEvent[]; whens: When[]; times: (number | undefined)[]; now: number; onChange: (i: number, value: When) => void }>) {
  return events.map((e, i) => (
    <WhenField
      key={e.id}
      label={timeLabel(e, events.length > 1)}
      value={whens[i]}
      at={times[i]}
      now={now}
      // No chips here, so the field never goes back to untouched.
      onChange={(next) => next && onChange(i, next)}
      anyDay
    />
  ))
}

export function EditSheet({ events, now, unit, types, trackers = [], partner, running, limitH, onSave, onClose }: Readonly<Props>) {
  const feedMax = useFeedMax()
  const [first] = events
  // An untouched time keeps the exact moment, seconds and all.
  const [whens, setWhens] = useState<When[]>(() => events.map((e) => ({ at: e.at })))
  const [form, setForm] = useState<EditForm>(() => editForm(first, unit))
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)
  const times = events.map((e, i) => resolveWhen(whens[i], now, { day: e.at }))
  const set = (patch: Partial<EditForm>) => setForm((current) => ({ ...current, ...patch }))

  const checked = editDrafts(events, times, form, now, partner, feedMax)
  const warning = editWarning(checked, editedSleep(events, times, now, partner, running), limitH)

  async function save() {
    const edits = editDrafts(events, times, form, now, partner, feedMax)
    if (typeof edits === 'string') return setError(edits)
    setSaving(true)
    const problem = await onSave(edits)
    setSaving(false)
    if (problem) setError(problem)
  }

  return (
    <Sheet
      title={`Edit ${editSubject(events, types, trackers)}`}
      onClose={onClose}
      footer={<SaveButton saving={saving} blocked={times.includes(undefined)} warned={warning !== undefined} onSave={() => void save()} />}
    >
      <div className="stack">
        <EditTimes events={events} whens={whens} times={times} now={now} onChange={(i, value) => setWhens(whens.map((w, j) => (j === i ? value : w)))} />
        <EditFields kind={first.kind} form={form} set={set} unit={form.unit} types={types} />
        <label className="field">
          <span className="field-label">{first.kind === 'note' ? 'Note' : 'Note (optional)'}</span>
          <textarea value={form.note} rows={3} onChange={(e) => set({ note: e.target.value })} />
        </label>
        <SleepWarning text={warning} />
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}
