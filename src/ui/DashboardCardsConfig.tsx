import type { CardId } from '../domain/cardOrder'
import {
  DASHBOARD_CARD_IDS,
  MAX_DASHBOARD_CARDS,
  moveDashboardCard,
  selectedDashboardCards,
} from '../domain/dashboardCards'
import type { TodayCardRow } from '../domain/todayCards.model'
import type { DashboardCardsConfigProps } from './dashboardCardsConfig.model'
import { ChevronDownIcon, ChevronUpIcon } from './icons'

function rowHint(row: TodayCardRow | undefined, featureOn: (f: string) => boolean): string | undefined {
  if (!row || row.features.length === 0) return undefined
  if (row.features.some(featureOn)) return undefined
  return `Requires ${row.features.join(' or ')} in Features`
}

export function DashboardCardsConfig({
  cards,
  order,
  featureOn,
  onSave,
  onReset,
  onManageTrackers,
}: Readonly<DashboardCardsConfigProps>) {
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
    </div>
  )
}
