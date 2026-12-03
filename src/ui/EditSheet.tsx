import { useState } from 'react'
import { activityLabel, type ActivityType } from '../domain/activities'
import { DraftEventSchema, type BabyEvent, type DraftEvent } from '../domain/events'
import { bodyUnits, EMPTY_MEASURE_TEXT, measureDraft, measureInputText, type MeasureText } from '../domain/growth'
import { sleepTimeProblem } from '../domain/sleepWhen'
import { resolveWhen, type When } from '../domain/when'
import { Sheet } from './controls'
import { eventHeading } from './kinds'
import { MeasureFields } from './MeasureFields'
import { OZ, type Unit } from './time'
import { WhenField } from './WhenField'

export interface EventEdit {
  id: string
  draft: DraftEvent
}

interface Props {
  /** One entry, or the start and end of a sleep. */
  events: BabyEvent[]
  now: number
  unit: Unit
  types: ActivityType[]
  onSave: (edits: EventEdit[]) => Promise<string | undefined>
  onClose: () => void
}

const toDisplay = (ml: number | undefined, unit: Unit) =>
  ml === undefined ? '' : String(unit === 'oz' ? Math.round((ml / OZ) * 100) / 100 : Math.round(ml))
const toMl = (value: string, unit: Unit) => (value.trim() === '' ? undefined : Number(value) * (unit === 'oz' ? OZ : 1))
const toInt = (value: string) => (value.trim() === '' ? undefined : Number(value))
const toDraft = ({ id: _id, loggedBy: _by, ...rest }: BabyEvent) => rest as DraftEvent

function SideSelect({ value, onChange }: Readonly<{ value: string; onChange: (side: string) => void }>) {
  return (
    <label className="field">
      <span className="field-label">Side</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Not set</option>
        <option value="left">Left</option>
        <option value="right">Right</option>
        <option value="both">Both</option>
      </select>
    </label>
  )
}

export function EditSheet({ events, now, unit, types, onSave, onClose }: Readonly<Props>) {
  const [first] = events
  // An untouched time keeps the exact moment, seconds and all.
  const [whens, setWhens] = useState<When[]>(() => events.map((e) => ({ at: e.at })))
  const times = events.map((e, i) => resolveWhen(whens[i], now, { day: e.at }))
  const [note, setNote] = useState(first.note ?? '')
  const [amount, setAmount] = useState(first.kind === 'feed' ? toDisplay(first.amountMl, unit) : '')
  const [method, setMethod] = useState(first.kind === 'feed' ? first.method : 'bottle')
  const [side, setSide] = useState(first.kind === 'feed' ? (first.side ?? '') : '')
  const [milk, setMilk] = useState(first.kind === 'feed' ? (first.milk ?? '') : '')
  const [leftMin, setLeftMin] = useState(first.kind === 'feed' ? String(first.leftMin ?? '') : '')
  const [rightMin, setRightMin] = useState(first.kind === 'feed' ? String(first.rightMin ?? '') : '')
  const [contents, setContents] = useState(first.kind === 'diaper' ? first.contents : 'wet')
  const [name, setName] = useState(first.kind === 'med' ? first.name : '')
  const [dose, setDose] = useState(first.kind === 'med' ? String(first.doseMl ?? '') : '')
  const [activity, setActivity] = useState(first.kind === 'activity' ? first.type : '')
  const [minutes, setMinutes] = useState(first.kind === 'activity' || first.kind === 'pump' ? String(first.durationMin ?? '') : '')
  const [pumpAmount, setPumpAmount] = useState(first.kind === 'pump' ? toDisplay(first.amountMl, unit) : '')
  const [pumpSide, setPumpSide] = useState(first.kind === 'pump' ? (first.side ?? '') : '')
  const [growth, setGrowth] = useState<MeasureText>(() =>
    first.kind === 'measure'
      ? { weight: measureInputText('weight', first.weightG, bodyUnits(unit)), length: measureInputText('length', first.lengthMm, bodyUnits(unit)), head: measureInputText('head', first.headMm, bodyUnits(unit)) }
      : EMPTY_MEASURE_TEXT,
  )
  const [vaccineDose, setVaccineDose] = useState(first.kind === 'vaccine' ? String(first.dose ?? '') : '')
  const [place, setPlace] = useState(first.kind === 'vaccine' ? (first.place ?? '') : '')
  const [lot, setLot] = useState(first.kind === 'vaccine' ? (first.lot ?? '') : '')
  const [error, setError] = useState<string>()
  const [saving, setSaving] = useState(false)

  function build(): EventEdit[] | string {
    const edits: EventEdit[] = []
    for (const [i, e] of events.entries()) {
      const at = times[i]
      if (at === undefined) return 'Enter a valid time'
      let draft: Record<string, unknown> = { ...toDraft(e), at }
      if (i === 0) {
        draft = { ...draft, note: note.trim() || undefined }
        if (e.kind === 'feed') {
          draft = {
            ...draft,
            method,
            amountMl: method === 'solids' ? undefined : toMl(amount, unit),
            side: method === 'breast' && side ? side : undefined,
            milk: method === 'bottle' && milk ? milk : undefined,
            leftMin: method === 'breast' ? toInt(leftMin) : undefined,
            rightMin: method === 'breast' ? toInt(rightMin) : undefined,
          }
        }
        if (e.kind === 'diaper') draft = { ...draft, contents }
        if (e.kind === 'med') draft = { ...draft, name: name.trim(), doseMl: toMl(dose, 'ml') }
        if (e.kind === 'activity') draft = { ...draft, type: activity, durationMin: toInt(minutes) }
        if (e.kind === 'measure') draft = { ...draft, ...measureDraft(growth, bodyUnits(unit)) }
        if (e.kind === 'vaccine') draft = { ...draft, dose: toInt(vaccineDose), place: place.trim() || undefined, lot: lot.trim() || undefined }
        if (e.kind === 'pump') {
          draft = { ...draft, amountMl: toMl(pumpAmount, unit), side: pumpSide || undefined, durationMin: toInt(minutes) }
        }
      }
      const parsed = DraftEventSchema.safeParse(draft)
      if (!parsed.success) return parsed.error.issues[0]?.message ?? 'Check the values'
      edits.push({ id: e.id, draft: parsed.data })
    }
    const startAt = edits.find((e) => e.draft.kind === 'sleep' && e.draft.phase === 'start')?.draft.at
    const endAt = edits.find((e) => e.draft.kind === 'sleep' && e.draft.phase === 'end')?.draft.at
    if (startAt !== undefined && endAt !== undefined) return sleepTimeProblem('end', endAt, now, startAt) ?? edits
    return edits
  }

  async function save() {
    const edits = build()
    if (typeof edits === 'string') return setError(edits)
    setSaving(true)
    const problem = await onSave(edits)
    setSaving(false)
    if (problem) setError(problem)
  }

  const labels = first.kind === 'sleep' ? ['Fell asleep', 'Woke up'] : ['Time']
  return (
    <Sheet
      title={`Edit ${events.length > 1 || first.kind === 'sleep' ? 'sleep' : eventHeading(first, types).toLowerCase()}`}
      onClose={onClose}
      footer={
        <button type="button" className="pill primary wide tall" disabled={saving || times.includes(undefined)} onClick={() => void save()}>
          {saving ? 'Saving…' : 'Save changes'}
        </button>
      }
    >
      <div className="stack">
        {events.map((e, i) => (
          <WhenField
            key={e.id}
            label={labels[events.length > 1 && e.kind === 'sleep' ? (e.phase === 'start' ? 0 : 1) : 0]}
            value={whens[i]}
            at={times[i]}
            now={now}
            // No chips here, so the field never goes back to untouched.
            onChange={(next) => next && setWhens(whens.map((w, j) => (j === i ? next : w)))}
            anyDay
          />
        ))}

        {first.kind === 'feed' && (
          <>
            <label className="field">
              <span className="field-label">Type</span>
              <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)}>
                <option value="bottle">Bottle</option>
                <option value="breast">Breast</option>
                <option value="solids">Solids</option>
              </select>
            </label>
            {method !== 'solids' && (
              <label className="field">
                <span className="field-label">Amount ({unit})</span>
                <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </label>
            )}
            {method === 'bottle' && (
              <label className="field">
                <span className="field-label">Milk</span>
                <select value={milk} onChange={(e) => setMilk(e.target.value)}>
                  <option value="">Not set</option>
                  <option value="breastmilk">Breastmilk</option>
                  <option value="formula">Formula</option>
                </select>
              </label>
            )}
            {method === 'breast' && (
              <>
                <SideSelect value={side} onChange={setSide} />
                <label className="field">
                  <span className="field-label">Left minutes</span>
                  <input inputMode="numeric" value={leftMin} onChange={(e) => setLeftMin(e.target.value)} />
                </label>
                <label className="field">
                  <span className="field-label">Right minutes</span>
                  <input inputMode="numeric" value={rightMin} onChange={(e) => setRightMin(e.target.value)} />
                </label>
              </>
            )}
          </>
        )}

        {first.kind === 'diaper' && (
          <label className="field">
            <span className="field-label">Contents</span>
            <select value={contents} onChange={(e) => setContents(e.target.value as typeof contents)}>
              <option value="wet">Wet</option>
              <option value="dirty">Dirty</option>
              <option value="both">Both</option>
            </select>
          </label>
        )}

        {first.kind === 'med' && (
          <>
            <label className="field">
              <span className="field-label">Medicine</span>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Dose (ml)</span>
              <input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} />
            </label>
          </>
        )}

        {first.kind === 'activity' && (
          <>
            <label className="field">
              <span className="field-label">Activity</span>
              <select value={activity} onChange={(e) => setActivity(e.target.value)}>
                {types.some((t) => t.id === activity) ? null : <option value={activity}>{activityLabel(types, activity)}</option>}
                {types.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Minutes</span>
              <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </label>
          </>
        )}

        {first.kind === 'pump' && (
          <>
            <label className="field">
              <span className="field-label">Amount ({unit})</span>
              <input inputMode="decimal" value={pumpAmount} onChange={(e) => setPumpAmount(e.target.value)} />
            </label>
            <SideSelect value={pumpSide} onChange={setPumpSide} />
            <label className="field">
              <span className="field-label">Minutes</span>
              <input inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
            </label>
          </>
        )}

        {first.kind === 'vaccine' && (
          <>
            <label className="field">
              <span className="field-label">Dose number (optional)</span>
              <input inputMode="numeric" value={vaccineDose} onChange={(e) => setVaccineDose(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Where (optional)</span>
              <input value={place} maxLength={80} onChange={(e) => setPlace(e.target.value)} />
            </label>
            <label className="field">
              <span className="field-label">Lot number (optional)</span>
              <input value={lot} maxLength={40} onChange={(e) => setLot(e.target.value)} />
            </label>
          </>
        )}

        {first.kind === 'measure' && <MeasureFields text={growth} units={bodyUnits(unit)} onChange={setGrowth} />}

        <label className="field">
          <span className="field-label">{first.kind === 'note' ? 'Note' : 'Note (optional)'}</span>
          <textarea value={note} rows={3} onChange={(e) => setNote(e.target.value)} />
        </label>
        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  )
}
