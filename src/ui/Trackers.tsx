import { useState } from 'react'
import type { MeasureTypeOption, NewTrackerInput, TrackerColor, TrackerDef, TrackerIcon } from '../domain/trackerStore.model'
import { type AlertHaptic, type AlertVibration, type MeasureType, type TrackerField } from '../domain/trackerSync.model'
import { triggerHaptic, vibratePhone } from '../notifications'
import { useChoices } from './choicesContext'
import { Badge, Sheet } from './controls'
import { alertDraftDirty, collectAlertUpdates, initialAlertDraft, parseAlertMinutes, parseHapticPatternInput } from './trackerAlerts'

export function TrackerAlertFields({
  alertMin,
  alertRepeat,
  alertVibrate,
  alertHaptic,
  alertHapticPattern,
  alertMessage,
  onMin,
  onRepeat,
  onVibrate,
  onHaptic,
  onHapticPattern,
  onMessage,
}: Readonly<{
  alertMin: string
  alertRepeat: boolean
  alertVibrate: AlertVibration
  alertHaptic: AlertHaptic
  alertHapticPattern: string
  alertMessage: string
  onMin: (v: string) => void
  onRepeat: (v: boolean) => void
  onVibrate: (v: AlertVibration) => void
  onHaptic: (v: AlertHaptic) => void
  onHapticPattern: (v: string) => void
  onMessage: (v: string) => void
}>) {
  const vibrationChoices = useChoices('alertVibration')
  const hapticChoices = useChoices('alertHaptic')

  return (
    <div className="stack">
      <div className="row-field">
        <label className="field">
          <span className="field-label">Timer alert (min)</span>
          <input inputMode="numeric" value={alertMin} placeholder="e.g. 5 (optional)" onChange={(e) => onMin(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">Vibrate</span>
          <select value={alertVibrate} onChange={(e) => onVibrate(e.target.value as AlertVibration)}>
            {vibrationChoices.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row-field">
        <label className="field">
          <span className="field-label">Haptics</span>
          <select value={alertHaptic} onChange={(e) => onHaptic(e.target.value as AlertHaptic)}>
            {hapticChoices.map((h) => (
              <option key={h.value} value={h.value}>
                {h.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="chip-button"
          onClick={() => {
            vibratePhone(alertVibrate, alertHaptic === 'custom' ? alertHapticPattern : undefined)
            void triggerHaptic(alertHaptic, alertHapticPattern)
          }}
        >
          Test feel
        </button>
      </div>
      {alertHaptic === 'custom' && (
        <label className="field">
          <span className="field-label">Custom haptic pattern (ms: buzz, pause, buzz…)</span>
          <input
            value={alertHapticPattern}
            maxLength={60}
            placeholder="e.g. 200, 100, 200"
            onChange={(e) => onHapticPattern(e.target.value)}
          />
        </label>
      )}
      <div className="row-field">
        <label className="field">
          <span className="field-label">Custom alert message</span>
          <input value={alertMessage} maxLength={120} placeholder="Optional notification text" onChange={(e) => onMessage(e.target.value)} />
        </label>
        <label className="dashboard-card-check">
          <input type="checkbox" checked={alertRepeat} onChange={(e) => onRepeat(e.target.checked)} />
          <span>Repeat every {alertMin.trim() || 'N'} min</span>
        </label>
      </div>
    </div>
  )
}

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

function validateTrackerMeta(label: string, goal: string): { ok: true; label: string; goal: string } | { ok: false; error: string } {
  const cleanLabel = label.trim()
  if (!cleanLabel) return { ok: false, error: 'Enter a tracker name' }
  const cleanGoal = goal.trim()
  if (cleanGoal !== '' && (!/^[1-9]\d{0,4}$/.test(cleanGoal) || Number(cleanGoal) <= 0)) {
    return { ok: false, error: 'Daily goal must be a whole number (1–99999)' }
  }
  return { ok: true, label: cleanLabel, goal: cleanGoal }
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
  const [alertDraft, setAlertDraft] = useState(() => initialAlertDraft(t))
  const [quick, setQuick] = useState(t.quick.join(', '))
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const initialGoal = t.goal === null ? '' : String(t.goal)
  const dirty =
    label.trim() !== t.label ||
    unit.trim() !== t.unit ||
    goal.trim() !== initialGoal ||
    alertDraftDirty(t, alertDraft) ||
    quick.trim() !== t.quick.join(', ')

  async function saveChanges() {
    setError(undefined)
    setSaved(false)
    const checked = validateTrackerMeta(label, goal)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    const alertUpdates = collectAlertUpdates(t, alertDraft)
    if (!alertUpdates.ok) {
      setError(alertUpdates.error)
      return
    }
    const updates: [TrackerField, string][] = [...alertUpdates.updates]
    if (checked.label !== t.label) updates.push(['label', checked.label])
    const cleanUnit = unit.trim()
    if (cleanUnit !== t.unit) updates.push(['unit', cleanUnit])
    if (checked.goal !== initialGoal) updates.push(['goal', checked.goal])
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
        <TrackerAlertFields
          alertMin={alertDraft.alertMin}
          alertRepeat={alertDraft.alertRepeat}
          alertVibrate={alertDraft.alertVibrate}
          alertHaptic={alertDraft.alertHaptic}
          alertHapticPattern={alertDraft.alertHapticPattern}
          alertMessage={alertDraft.alertMessage}
          onMin={(v) => {
            setAlertDraft((d) => ({ ...d, alertMin: v }))
            setSaved(false)
          }}
          onRepeat={(v) => {
            setAlertDraft((d) => ({ ...d, alertRepeat: v }))
            setSaved(false)
          }}
          onVibrate={(v) => {
            setAlertDraft((d) => ({ ...d, alertVibrate: v }))
            setSaved(false)
          }}
          onHaptic={(v) => {
            setAlertDraft((d) => ({ ...d, alertHaptic: v }))
            setSaved(false)
          }}
          onHapticPattern={(v) => {
            setAlertDraft((d) => ({ ...d, alertHapticPattern: v }))
            setSaved(false)
          }}
          onMessage={(v) => {
            setAlertDraft((d) => ({ ...d, alertMessage: v }))
            setSaved(false)
          }}
        />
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
  const [alertMin, setAlertMin] = useState('')
  const [alertRepeat, setAlertRepeat] = useState(false)
  const [alertVibrate, setAlertVibrate] = useState<AlertVibration>('pulse')
  const [alertHaptic, setAlertHaptic] = useState<AlertHaptic>('success')
  const [alertHapticPattern, setAlertHapticPattern] = useState('')
  const [alertMessage, setAlertMessage] = useState('')
  const [error, setError] = useState<string>()

  const active = trackers.filter((t) => t.state === 'active')
  const hidden = trackers.filter((t) => t.state === 'hidden')

  async function add() {
    setError(undefined)
    const parsedAlert = parseAlertMinutes(alertMin)
    if (!parsedAlert.ok) {
      setError(parsedAlert.error)
      return
    }
    const parsedPattern = parseHapticPatternInput(alertHapticPattern)
    if (!parsedPattern.ok) {
      setError(parsedPattern.error)
      return
    }
    try {
      await onCreate({
        label: name,
        measure,
        unit,
        alertMin: parsedAlert.value,
        alertRepeat,
        alertVibrate,
        alertHaptic,
        alertHapticPattern: parsedPattern.value,
        alertMessage,
      })
      setName('')
      setUnit('')
      setAlertMin('')
      setAlertRepeat(false)
      setAlertVibrate('pulse')
      setAlertHaptic('success')
      setAlertHapticPattern('')
      setAlertMessage('')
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
          <TrackerAlertFields
            alertMin={alertMin}
            alertRepeat={alertRepeat}
            alertVibrate={alertVibrate}
            alertHaptic={alertHaptic}
            alertHapticPattern={alertHapticPattern}
            alertMessage={alertMessage}
            onMin={setAlertMin}
            onRepeat={setAlertRepeat}
            onVibrate={setAlertVibrate}
            onHaptic={setAlertHaptic}
            onHapticPattern={setAlertHapticPattern}
            onMessage={setAlertMessage}
          />
          {error && <p className="field-error">{error}</p>}
          <button type="submit" className="pill primary" disabled={!name.trim()}>
            Add tracker
          </button>
        </form>

        {active.map((t, i) => (
          <TrackerRow
            key={`${t.id}:${t.label}:${t.unit}:${t.goal ?? ''}:${t.alertMin ?? ''}:${t.alertRepeat ? 1 : 0}:${t.alertVibrate}:${t.alertHaptic}:${t.alertHapticPattern}:${t.alertMessage}:${t.quick.join(',')}`}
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
