import type { ReactNode } from 'react'
import { activityLabel, type ActivityType } from '../domain/activities'
import type { BabyEvent } from '../domain/events'
import { bodyUnits } from '../domain/growth'
import { useChoices } from './choicesContext'
import { sanitizeDecimalInput } from './editDrafts'
import type { EditForm } from './editDrafts.model'
import { MeasureFields } from './MeasureFields'
import type { Unit } from './time'

interface Props {
  form: EditForm
  set: (patch: Partial<EditForm>) => void
  unit: Unit
  types: ActivityType[]
}

function TextField({ label, value, onChange, inputMode, maxLength }: Readonly<{ label: string; value: string; onChange: (value: string) => void; inputMode?: 'decimal' | 'numeric'; maxLength?: number }>) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input inputMode={inputMode} value={value} maxLength={maxLength} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function Select({ label, value, onChange, options }: Readonly<{ label: string; value: string; onChange: (value: string) => void; options: [string, string][] }>) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  )
}

function useSideOptions(): [string, string][] {
  return [['', 'Not set'], ...useChoices('side').map((c): [string, string] => [c.value, c.label])]
}

function BottleFields({ form, set }: Readonly<Props>) {
  return (
    <Select
      label="Milk"
      value={form.milk}
      onChange={(milk) => set({ milk })}
      options={[
        ['', 'Not set'],
        ['breastmilk', 'Breastmilk'],
        ['formula', 'Formula'],
      ]}
    />
  )
}

function BreastFields({ form, set }: Readonly<Props>) {
  const sides = useSideOptions()
  return (
    <>
      <Select label="Side" value={form.side} onChange={(side) => set({ side })} options={sides} />
      <TextField label="Left minutes" inputMode="numeric" value={form.leftMin} onChange={(leftMin) => set({ leftMin })} />
      <TextField label="Right minutes" inputMode="numeric" value={form.rightMin} onChange={(rightMin) => set({ rightMin })} />
    </>
  )
}

const METHOD_FIELDS: Record<EditForm['method'], ((props: Readonly<Props>) => ReactNode) | null> = { bottle: BottleFields, breast: BreastFields, solids: null }

function FeedFields(p: Readonly<Props>) {
  const { form, set, unit } = p
  const More = METHOD_FIELDS[form.method]
  return (
    <>
      <Select
        label="Type"
        value={form.method}
        onChange={(method) => set({ method: method as EditForm['method'] })}
        options={[
          ['bottle', 'Bottle'],
          ['breast', 'Breast'],
          ['solids', 'Solids'],
        ]}
      />
      {form.method !== 'solids' && (
        <TextField
          label={`Amount (${unit})`}
          inputMode="decimal"
          value={form.amount}
          onChange={(amount) => set({ amount: sanitizeDecimalInput(amount) })}
        />
      )}
      {More && <More {...p} />}
    </>
  )
}

function DiaperFields({ form, set }: Readonly<Props>) {
  return (
    <Select
      label="Contents"
      value={form.contents}
      onChange={(contents) => set({ contents: contents as EditForm['contents'] })}
      options={[
        ['wet', 'Wet'],
        ['dirty', 'Dirty'],
        ['both', 'Both'],
      ]}
    />
  )
}

function MedFields({ form, set }: Readonly<Props>) {
  return (
    <>
      <TextField label="Medicine" value={form.name} onChange={(name) => set({ name })} />
      <TextField label="Dose (ml)" inputMode="decimal" value={form.dose} onChange={(dose) => set({ dose })} />
    </>
  )
}

function ActivityFields({ form, set, types }: Readonly<Props>) {
  // A type the list no longer has still shows, so saving does not silently change it.
  const missing: [string, string][] = types.some((t) => t.id === form.activity) ? [] : [[form.activity, activityLabel(types, form.activity)]]
  return (
    <>
      <Select label="Activity" value={form.activity} onChange={(activity) => set({ activity })} options={[...missing, ...types.map((t): [string, string] => [t.id, t.label])]} />
      <TextField label="Minutes" inputMode="numeric" value={form.minutes} onChange={(minutes) => set({ minutes })} />
    </>
  )
}

function PumpFields({ form, set, unit }: Readonly<Props>) {
  const sides = useSideOptions()
  return (
    <>
      <TextField label={`Amount (${unit})`} inputMode="decimal" value={form.pumpAmount} onChange={(pumpAmount) => set({ pumpAmount })} />
      <Select label="Side" value={form.pumpSide} onChange={(pumpSide) => set({ pumpSide })} options={sides} />
      <TextField label="Minutes" inputMode="numeric" value={form.minutes} onChange={(minutes) => set({ minutes })} />
    </>
  )
}

function VaccineFields({ form, set }: Readonly<Props>) {
  return (
    <>
      <TextField label="Dose number (optional)" inputMode="numeric" value={form.vaccineDose} onChange={(vaccineDose) => set({ vaccineDose })} />
      <TextField label="Where (optional)" value={form.place} maxLength={80} onChange={(place) => set({ place })} />
      <TextField label="Lot number (optional)" value={form.lot} maxLength={40} onChange={(lot) => set({ lot })} />
    </>
  )
}

function GrowthFields({ form, set, unit }: Readonly<Props>) {
  return <MeasureFields text={form.growth} units={bodyUnits(unit)} onChange={(growth) => set({ growth })} />
}

function trackValueLabel(form: EditForm): string {
  if (form.trackUnit) return `Value (${form.trackUnit})`
  return form.trackMeasure === 'count' ? 'Count' : 'Value'
}

function TrackFields({ form, set }: Readonly<Props>) {
  if (form.trackMeasure === 'done') return null
  return (
    <TextField
      label={trackValueLabel(form)}
      inputMode={form.trackMeasure === 'count' ? 'numeric' : 'decimal'}
      value={form.trackValue}
      onChange={(trackValue) => set({ trackValue })}
    />
  )
}

const FIELDS: Partial<Record<BabyEvent['kind'], (props: Readonly<Props>) => ReactNode>> = {
  feed: FeedFields,
  diaper: DiaperFields,
  med: MedFields,
  activity: ActivityFields,
  pump: PumpFields,
  vaccine: VaccineFields,
  measure: GrowthFields,
  track: TrackFields,
}

/** The boxes for one kind of entry; a sleep or a note has none of its own. */
export function EditFields({ kind, ...props }: Readonly<Props & { kind: BabyEvent['kind'] }>) {
  const Fields = FIELDS[kind]
  return Fields ? <Fields {...props} /> : null
}
