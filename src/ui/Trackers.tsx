import { useState } from 'react'
import type { MeasureTypeOption, NewTrackerInput, TrackerColor, TrackerDef, TrackerIcon } from '../domain/trackerStore.model'
import type { MeasureType, TrackerField } from '../domain/trackerSync.model'
import { Badge, Sheet } from './controls'

interface TrackersSheetProps {
  readonly trackers: readonly TrackerDef[]
  readonly icons: readonly TrackerIcon[]
  readonly colors: readonly TrackerColor[]
  readonly measures: readonly MeasureTypeOption[]
  readonly onCreate: (input: NewTrackerInput) => Promise<void>
  readonly onUpdate: (trackerId: string, field: TrackerField, value: string) => Promise<void>
  readonly onPin: (trackerId: string, pinned: boolean) => Promise<void>
  readonly onClose: () => void
}

function parseQuickInput(raw: string): string {
  const nums = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
    .slice(0, 8)
  return nums.length > 0 ? JSON.stringify(nums) : ''
}

function TrackerRow({
  t,
  icons,
  colors,
  canUp,
  canDown,
  onMove,
  onUpdate,
  onPin,
}: Readonly<{
  t: TrackerDef
  icons: readonly TrackerIcon[]
  colors: readonly TrackerColor[]
  canUp: boolean
  canDown: boolean
  onMove: (dir: -1 | 1) => void
  onUpdate: (trackerId: string, field: TrackerField, value: string) => Promise<void>
  onPin: (trackerId: string, pinned: boolean) => Promise<void>
}>) {
  const [label, setLabel] = useState(t.label)
  const [unit, setUnit] = useState(t.unit)
  const [goal, setGoal] = useState(t.goal === null ? '' : String(t.goal))
  const [quick, setQuick] = useState(t.quick.join(', '))

  return (
    <section className="card">
      <div className="card-head">
        <h3>{t.label}</h3>
        <Badge tone="lilac">{t.measure}</Badge>
      </div>
      <div className="stack">
        <label className="field">
          <span className="field-label">Name</span>
          <input
            value={label}
            maxLength={30}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => label.trim() && label.trim() !== t.label && void onUpdate(t.id, 'label', label.trim())}
          />
        </label>
        <div className="row-field">
          <label className="field">
            <span className="field-label">Icon</span>
            <select value={t.icon} onChange={(e) => void onUpdate(t.id, 'icon', e.target.value)}>
              {icons.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Color</span>
            <select value={t.color} onChange={(e) => void onUpdate(t.id, 'color', e.target.value)}>
              {colors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {(t.measure === 'number' || t.measure === 'count') && (
          <label className="field">
            <span className="field-label">Unit</span>
            <input
              value={unit}
              maxLength={16}
              placeholder="e.g. °F, oz, reps"
              onChange={(e) => setUnit(e.target.value)}
              onBlur={() => unit.trim() !== t.unit && void onUpdate(t.id, 'unit', unit.trim())}
            />
          </label>
        )}
        {(t.measure === 'minutes' || t.measure === 'count') && (
          <div className="row-field">
            <label className="field">
              <span className="field-label">Daily goal</span>
              <input
                inputMode="numeric"
                value={goal}
                placeholder="Optional"
                onChange={(e) => setGoal(e.target.value)}
                onBlur={() => {
                  const clean = goal.trim()
                  if (clean === '' || (/^[1-9]\d{0,4}$/.test(clean) && Number(clean) > 0)) {
                    if (clean !== (t.goal === null ? '' : String(t.goal))) void onUpdate(t.id, 'goal', clean)
                  }
                }}
              />
            </label>
            <label className="field">
              <span className="field-label">Quick values</span>
              <input
                value={quick}
                placeholder="e.g. 3, 5, 10"
                onChange={(e) => setQuick(e.target.value)}
                onBlur={() => {
                  const next = parseQuickInput(quick)
                  if (next !== (t.quick.length ? JSON.stringify(t.quick) : '')) void onUpdate(t.id, 'quick', next)
                }}
              />
            </label>
          </div>
        )}
        <div className="row-actions">
          <button type="button" className="chip-button" onClick={() => void onPin(t.id, !t.pinned)}>
            {t.pinned ? 'Pinned on Today' : 'Pin to Today'}
          </button>
          <button type="button" className="chip-button" disabled={!canUp} onClick={() => onMove(-1)}>
            Up
          </button>
          <button type="button" className="chip-button" disabled={!canDown} onClick={() => onMove(1)}>
            Down
          </button>
          <button
            type="button"
            className="chip-button"
            onClick={() => void onUpdate(t.id, 'state', t.state === 'active' ? 'hidden' : 'active')}
          >
            {t.state === 'active' ? 'Hide' : 'Restore'}
          </button>
        </div>
      </div>
    </section>
  )
}

export function TrackersSheet({ trackers, icons, colors, measures, onCreate, onUpdate, onPin, onClose }: Readonly<TrackersSheetProps>) {
  const [name, setName] = useState('')
  const [measure, setMeasure] = useState<MeasureType>(measures[0]?.id ?? 'minutes')
  const [unit, setUnit] = useState('')
  const [error, setError] = useState<string>()

  async function add() {
    setError(undefined)
    try {
      await onCreate({ label: name, measure, unit })
      setName('')
      setUnit('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add tracker')
    }
  }

  async function move(index: number, dir: -1 | 1) {
    const other = trackers[index + dir]
    const current = trackers[index]
    if (!current || !other) return
    await onUpdate(current.id, 'sort', String(other.sort))
    await onUpdate(other.id, 'sort', String(current.sort))
  }

  return (
    <Sheet title="Manage trackers" onClose={onClose}>
      <div className="stack">
        <form
          className="card stack"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <div className="card-head">
            <h3>Add tracker</h3>
          </div>
          <label className="field">
            <span className="field-label">Name</span>
            <input value={name} maxLength={30} placeholder="e.g. Vitamin D, Temperature" onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="row-field">
            <label className="field">
              <span className="field-label">Measure</span>
              <select value={measure} onChange={(e) => setMeasure(e.target.value as MeasureType)}>
                {measures.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            {(measure === 'number' || measure === 'count') && (
              <label className="field">
                <span className="field-label">Unit</span>
                <input value={unit} maxLength={16} placeholder="e.g. °F" onChange={(e) => setUnit(e.target.value)} />
              </label>
            )}
          </div>
          {error && <p className="field-error">{error}</p>}
          <button type="submit" className="pill primary" disabled={!name.trim()}>
            Add tracker
          </button>
        </form>

        {trackers.map((t, i) => (
          <TrackerRow
            key={t.id}
            t={t}
            icons={icons}
            colors={colors}
            canUp={i > 0}
            canDown={i < trackers.length - 1}
            onMove={(dir) => void move(i, dir)}
            onUpdate={onUpdate}
            onPin={onPin}
          />
        ))}
      </div>
    </Sheet>
  )
}
