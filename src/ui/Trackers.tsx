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
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const initialGoal = t.goal === null ? '' : String(t.goal)
  const initialQuick = t.quick.join(', ')
  const dirty = label.trim() !== t.label || unit.trim() !== t.unit || goal.trim() !== initialGoal || quick.trim() !== initialQuick

  async function saveChanges() {
    setError(undefined)
    setSaved(false)
    const cleanLabel = label.trim()
    if (!cleanLabel) {
      setError('Enter a tracker name')
      return
    }
    const cleanGoal = goal.trim()
    if (cleanGoal !== '' && (!/^[1-9]\d{0,4}$/.test(cleanGoal) || Number(cleanGoal) <= 0)) {
      setError('Daily goal must be a whole number (1–99999)')
      return
    }
    const updates: [TrackerField, string][] = []
    if (cleanLabel !== t.label) updates.push(['label', cleanLabel])
    const cleanUnit = unit.trim()
    if (cleanUnit !== t.unit) updates.push(['unit', cleanUnit])
    if (cleanGoal !== initialGoal) updates.push(['goal', cleanGoal])
    const nextQuick = parseQuickInput(quick)
    if (nextQuick !== (t.quick.length ? JSON.stringify(t.quick) : '')) updates.push(['quick', nextQuick])
    await updates.reduce<Promise<void>>(
      (done, [field, value]) => done.then(() => onUpdate(t.id, field, value)),
      Promise.resolve(),
    )
    setSaved(true)
  }

  async function removeTracker() {
    if (t.pinned) await onPin(t.id, false)
    await onUpdate(t.id, 'state', 'hidden')
  }

  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        void saveChanges()
      }}
    >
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
            onChange={(e) => {
              setLabel(e.target.value)
              setSaved(false)
            }}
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
              onChange={(e) => {
                setUnit(e.target.value)
                setSaved(false)
              }}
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
                onChange={(e) => {
                  setGoal(e.target.value)
                  setSaved(false)
                }}
              />
            </label>
            <label className="field">
              <span className="field-label">Quick values</span>
              <input
                value={quick}
                placeholder="e.g. 3, 5, 10"
                onChange={(e) => {
                  setQuick(e.target.value)
                  setSaved(false)
                }}
              />
            </label>
          </div>
        )}
        {error && <p className="field-error">{error}</p>}
        <div className="row-actions">
          <button type="submit" className={dirty ? 'pill primary' : 'chip-button'} disabled={!dirty}>
            {saved && !dirty ? 'Saved' : 'Save'}
          </button>
          <button type="button" className="chip-button" onClick={() => void onPin(t.id, !t.pinned)}>
            {t.pinned ? 'Pinned on Today' : 'Pin to Today'}
          </button>
          <button type="button" className="chip-button" disabled={!canUp} onClick={() => onMove(-1)}>
            Up
          </button>
          <button type="button" className="chip-button" disabled={!canDown} onClick={() => onMove(1)}>
            Down
          </button>
          <button type="button" className="chip-button" onClick={() => void onUpdate(t.id, 'state', 'hidden')}>
            Hide
          </button>
          {confirmDelete ? (
            <>
              <button type="button" className="chip-button danger" onClick={() => void removeTracker()}>
                Confirm delete
              </button>
              <button type="button" className="link muted" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="link muted" onClick={() => setConfirmDelete(true)}>
              Delete
            </button>
          )}
        </div>
      </div>
    </form>
  )
}

export function TrackersSheet({ trackers, icons, colors, measures, onCreate, onUpdate, onPin, onClose }: Readonly<TrackersSheetProps>) {
  const [name, setName] = useState('')
  const [measure, setMeasure] = useState<MeasureType>(measures[0]?.id ?? 'minutes')
  const [unit, setUnit] = useState('')
  const [error, setError] = useState<string>()

  const active = trackers.filter((t) => t.state === 'active')
  const hidden = trackers.filter((t) => t.state === 'hidden')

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
    const other = active[index + dir]
    const current = active[index]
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

        {active.map((t, i) => (
          <TrackerRow
            key={`${t.id}:${t.label}:${t.unit}:${t.goal ?? ''}:${t.quick.join(',')}`}
            t={t}
            icons={icons}
            colors={colors}
            canUp={i > 0}
            canDown={i < active.length - 1}
            onMove={(dir) => void move(i, dir)}
            onUpdate={onUpdate}
            onPin={onPin}
          />
        ))}

        {hidden.length > 0 && (
          <details className="card profile-section">
            <summary className="profile-section-summary">
              <span className="profile-section-title">Hidden / deleted trackers ({hidden.length})</span>
            </summary>
            <div className="profile-section-body stack">
              {hidden.map((t) => (
                <div key={t.id} className="row-field">
                  <span>
                    <strong>{t.label}</strong> <small className="muted">({t.measure})</small>
                  </span>
                  <button type="button" className="chip-button" onClick={() => void onUpdate(t.id, 'state', 'active')}>
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </Sheet>
  )
}
