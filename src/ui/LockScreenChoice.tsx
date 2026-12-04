import { useId, useState } from 'react'
import { selectLockScreen, selectLockScreenRetry } from '../state/lockScreen'
import { useAppSelector } from '../state/useAppState'
import type { LockScreenChoiceProps } from './LockScreenChoice.model'

const LEGEND = 'On the lock screen'
const SAVE_LABEL = 'Save'
const RETRY_LABEL = 'Try again'

/**
 * The Android lock screen choice: visible radios from the table, saved with an explicit button. Renders nothing
 * without choices (not Android). After a failed update the button stays enabled as Try again.
 */
export function LockScreenChoice({ choices, state, onSave }: Readonly<LockScreenChoiceProps>) {
  const value = useAppSelector(state, selectLockScreen)
  const retry = useAppSelector(state, selectLockScreenRetry)
  const [draft, setDraft] = useState(value)
  const [lastValue, setLastValue] = useState(value)
  const name = useId()
  // A saved or reloaded value replaces the draft.
  if (value !== lastValue) {
    setLastValue(value)
    setDraft(value)
  }
  if (choices.length === 0) return null
  const unchanged = draft === value
  return (
    <fieldset className="choice-group">
      <legend>{LEGEND}</legend>
      {choices.map((c) => {
        const inputId = `${name}-${c.id}`
        const hintId = `${inputId}-hint`
        return (
          <div key={c.id} className="choice-row">
            <input
              type="radio"
              className="choice-radio"
              id={inputId}
              name={name}
              value={c.id}
              checked={draft === c.id}
              aria-describedby={hintId}
              onChange={() => setDraft(c.id)}
            />
            <label htmlFor={inputId}>{c.label}</label>
            <p id={hintId} className="choice-hint">
              {c.hint}
            </p>
          </div>
        )
      })}
      <div className="card-foot">
        <button type="button" className="pill primary" disabled={unchanged && !retry} onClick={() => onSave(draft)}>
          {unchanged && retry ? RETRY_LABEL : SAVE_LABEL}
        </button>
      </div>
    </fieldset>
  )
}
