import { useState } from 'react'
import { feedChipAmounts, MAX_FEED_CHIPS, parseTypedAmounts } from '../domain/feedChips'
import type { FeedChipMilk } from '../domain/feedChips.model'
import type { FeedChipsSettings } from './dashboardCardsConfig.model'
import { useFeedMax } from './feedMaxContext'

const MILK_CHOICES: readonly { value: FeedChipMilk; label: string }[] = [
  { value: 'last', label: 'The milk used last' },
  { value: 'formula', label: 'Formula' },
  { value: 'breastmilk', label: 'Breastmilk' },
]

/** Settings for the quick amounts under the Last Feed card: which amounts, how many, and which milk they start on. */
export function FeedChipsConfig({ config, unit, quickPicks, onChange }: Readonly<FeedChipsSettings>) {
  const feedMax = useFeedMax()
  const custom = unit === 'oz' ? config.customOz : config.customMl
  const unitLabel = unit === 'oz' ? 'oz' : 'mL'
  const customText = custom.join(', ')
  const [draft, setDraft] = useState(customText)
  // The stored amounts changed under the box (a lower largest bottle drops some): show what is really kept.
  const [syncedText, setSyncedText] = useState(customText)
  if (syncedText !== customText) {
    setSyncedText(customText)
    setDraft(customText)
  }
  const [error, setError] = useState<string>()
  const shown = feedChipAmounts(config, unit, quickPicks, feedMax)

  function saveAmounts() {
    const checked = parseTypedAmounts(draft, unit, feedMax)
    if (!checked.ok) {
      setError(checked.error)
      return
    }
    setError(undefined)
    onChange(unit === 'oz' ? { customOz: checked.amounts } : { customMl: checked.amounts })
    setDraft(checked.amounts.join(', '))
  }

  return (
    <div className="stack">
      <h4>Feed card quick amounts</h4>
      <label>
        <input type="checkbox" checked={config.show} onChange={(e) => onChange({ show: e.target.checked })} /> Show quick amounts on the Feed card
      </label>
      {config.show && (
        <>
          <p className="muted small">
            Showing: {shown.length ? shown.map((a) => `${a} ${unitLabel}`).join(', ') : 'nothing'}.
          </p>
          <label className="field">
            <span className="field-label">My amounts in {unitLabel} (up to {MAX_FEED_CHIPS}, separated by commas)</span>
            <input
              value={draft}
              inputMode="decimal"
              placeholder={quickPicks.slice(0, config.defaultCount).join(', ')}
              aria-invalid={error ? true : undefined}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && saveAmounts()}
            />
          </label>
          {error && <p className="warning" role="alert">{error}</p>}
          <div className="card-foot">
            <button type="button" className="chip-button" onClick={saveAmounts}>
              Save amounts
            </button>
            <button
              type="button"
              className="link muted"
              disabled={custom.length === 0 && !draft}
              onClick={() => {
                setDraft('')
                setError(undefined)
                onChange(unit === 'oz' ? { customOz: [] } : { customMl: [] })
              }}
            >
              Use my quick picks
            </button>
          </div>
          {custom.length === 0 && (
            <label className="field">
              <span className="field-label">How many quick picks to show</span>
              <select value={config.defaultCount} onChange={(e) => onChange({ defaultCount: Number(e.target.value) })}>
                {Array.from({ length: MAX_FEED_CHIPS + 1 }, (_, n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span className="field-label">Milk the amounts start on</span>
            <select value={config.milk} onChange={(e) => onChange({ milk: e.target.value as FeedChipMilk })}>
              {MILK_CHOICES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input type="checkbox" checked={config.showMilkButton} onChange={(e) => onChange({ showMilkButton: e.target.checked })} /> Show the milk switch
            button
          </label>
        </>
      )}
      <p className="muted small">The quick picks themselves are edited under Quick picks &amp; goals.</p>
    </div>
  )
}
