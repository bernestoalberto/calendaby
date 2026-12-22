import { useState } from 'react'
import type { CardId } from '../domain/cardOrder.model'
import {
  DASHBOARD_CARD_IDS,
  MAX_DASHBOARD_CARDS,
  moveDashboardCard,
  selectedDashboardCards,
} from '../domain/dashboardCards'
import type { TodayCardRow } from '../domain/todayCards.model'
import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackerField } from '../domain/trackerSync.model'
import type { DashboardCardsConfigProps } from './dashboardCardsConfig.model'
import { ChevronDownIcon, ChevronUpIcon } from './icons'
import { alertDraftDirty, alertSummary, applyTrackerUpdates, collectAlertUpdates, initialAlertDraft } from './trackerAlerts'
import { FeedChipsConfig } from './FeedChipsConfig'
import { TrackerAlertFields } from './Trackers'

function rowHint(row: TodayCardRow | undefined, featureOn: (f: string) => boolean): string | undefined {
  if (!row || row.features.length === 0) return undefined
  if (row.features.some(featureOn)) return undefined
  return `Requires ${row.features.join(' or ')} in Features`
}

function DashboardTrackerAlertRow({
  t,
  onUpdate,
}: Readonly<{ t: TrackerDef; onUpdate: (trackerId: string, field: TrackerField, value: string) => Promise<void> }>) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(() => initialAlertDraft(t))
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)

  const dirty = alertDraftDirty(t, draft)

  async function save() {
    setError(undefined)
    setSaved(false)
    const checked = collectAlertUpdates(t, draft)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    await applyTrackerUpdates(t.id, checked.updates, onUpdate)
    setSaved(true)
  }

  return (
    <li className="stack">
      <div className="dashboard-card-row">
        <span className="dashboard-card-label">
          <b>{t.label}</b>
          <small className="muted">{alertSummary(t)}</small>
        </span>
        <button type="button" className="chip-button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {open ? 'Done' : 'Edit'}
        </button>
      </div>
      {open && (
        <div className="stack">
          <TrackerAlertFields
            alertMin={draft.alertMin}
            alertRepeat={draft.alertRepeat}
            alertVibrate={draft.alertVibrate}
            alertHaptic={draft.alertHaptic}
            alertHapticPattern={draft.alertHapticPattern}
            alertMessage={draft.alertMessage}
            onMin={(v) => {
              setDraft((d) => ({ ...d, alertMin: v }))
              setSaved(false)
            }}
            onRepeat={(v) => {
              setDraft((d) => ({ ...d, alertRepeat: v }))
              setSaved(false)
            }}
            onVibrate={(v) => {
              setDraft((d) => ({ ...d, alertVibrate: v }))
              setSaved(false)
            }}
            onHaptic={(v) => {
              setDraft((d) => ({ ...d, alertHaptic: v }))
              setSaved(false)
            }}
            onHapticPattern={(v) => {
              setDraft((d) => ({ ...d, alertHapticPattern: v }))
              setSaved(false)
            }}
            onMessage={(v) => {
              setDraft((d) => ({ ...d, alertMessage: v }))
              setSaved(false)
            }}
          />
          {error && <p className="field-error">{error}</p>}
          <div className="card-foot">
            <button type="button" className={dirty ? 'pill primary' : 'chip-button'} disabled={!dirty} onClick={() => void save()}>
              {saved && !dirty ? 'Saved' : 'Save alert'}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

export function DashboardCardsConfig({
  cards,
  order,
  featureOn,
  onSave,
  onReset,
  onManageTrackers,
  trackers,
  onUpdateTracker,
  feedChips,
}: Readonly<DashboardCardsConfigProps>) {
  const activeTrackers = (trackers ?? []).filter((t) => t.state === 'active')
  const byId = new Map(cards.map((c) => [c.id, c]))
  const selected = selectedDashboardCards(cards, order)
  const atLimit = selected.length >= MAX_DASHBOARD_CARDS
  const displayIds: CardId[] = [...selected, ...DASHBOARD_CARD_IDS.filter((id) => !selected.includes(id))]

  function toggle(id: CardId) {
    if (selected.includes(id)) {
      onSave(selected.filter((item) => item !== id))
      return
    }
    if (!atLimit) onSave([...selected, id])
  }

  return (
    <div>
      <p className="muted">
        Choose up to {MAX_DASHBOARD_CARDS} cards for the top of Today and set their order ({selected.length}/{MAX_DASHBOARD_CARDS} selected).
      </p>
      <ul className="dashboard-cards-list">
        {displayIds.map((id) => {
          const row = byId.get(id)
          const pos = selected.indexOf(id)
          const checked = pos >= 0
          const disabled = !checked && atLimit
          const hint = rowHint(row, featureOn)
          const label = row?.label ?? id
          return (
            <li key={id} className="dashboard-card-row">
              <label className="dashboard-card-check">
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disabled}
                  onChange={() => toggle(id)}
                />
                <span className="dashboard-card-label">
                  <b>{label}</b>
                  {hint && <small className="muted">{hint}</small>}
                </span>
              </label>
              {checked && (
                <span className="dashboard-card-order">
                  <span className="muted small dashboard-card-pos">{pos + 1}</span>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${label} up`}
                    disabled={pos === 0}
                    onClick={() => onSave(moveDashboardCard(selected, id, -1))}
                  >
                    <ChevronUpIcon width={18} height={18} />
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Move ${label} down`}
                    disabled={pos === selected.length - 1}
                    onClick={() => onSave(moveDashboardCard(selected, id, 1))}
                  >
                    <ChevronDownIcon width={18} height={18} />
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
      <div className="card-foot">
        {onManageTrackers && (
          <button type="button" className="chip-button" onClick={onManageTrackers}>
            Manage custom trackers
          </button>
        )}
        <button type="button" className="link muted" onClick={onReset}>
          Reset to defaults
        </button>
      </div>
      {feedChips && <FeedChipsConfig key={feedChips.unit} {...feedChips} />}
      {onUpdateTracker && activeTrackers.length > 0 && (
        <div className="stack">
          <h4>Timer alerts &amp; vibration</h4>
          <p className="muted small">Alert and vibrate your phone when an activity or custom tracker timer reaches your target.</p>
          <ul className="dashboard-cards-list">
            {activeTrackers.map((t) => (
              <DashboardTrackerAlertRow
                key={`${t.id}:${t.alertMin ?? ''}:${t.alertRepeat ? 1 : 0}:${t.alertVibrate}:${t.alertHaptic}:${t.alertHapticPattern}:${t.alertMessage}`}
                t={t}
                onUpdate={onUpdateTracker}
              />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
