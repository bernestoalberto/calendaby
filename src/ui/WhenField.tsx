import { useId, useState } from 'react'
import type { When } from '../domain/when'
import { dayWord, fromLocalInput, toLocalInput } from './time'

interface Props {
  label: string
  /** What the parent chose; null while untouched. */
  value: When | null
  /** The moment that choice means, or undefined when there is none to show. */
  at: number | undefined
  now: number
  onChange: (value: When | null) => void
  /** One-tap "N min ago" choices. Without them no chips are shown. */
  ago?: number[]
  /** What going back to the untouched time is called. */
  untouched?: string
  /** Offers a full date and time for entries older than yesterday. */
  anyDay?: boolean
}

export function WhenField({ label, value, at, now, onChange, ago, untouched = 'Now', anyDay }: Readonly<Props>) {
  const id = useId()
  // The date-and-time text once "Another day" is chosen; null while only the time is asked.
  const [dated, setDated] = useState<string | null>(null)
  const unreadable = value !== null && at === undefined
  const day = dated === null && at !== undefined ? dayWord(at, now) : undefined
  const typed = value !== null && 'clock' in value ? value.clock : undefined
  const time = typed ?? (at === undefined ? '' : toLocalInput(at).slice(11))
  const described = [day && `${id}-day`, unreadable && `${id}-error`].filter(Boolean).join(' ')

  function choose(next: When | null) {
    setDated(null)
    onChange(next)
  }

  function anotherDay() {
    setDated(at === undefined ? '' : toLocalInput(at))
    // Pinned, so the moment on screen stops following the clock.
    if (at !== undefined) onChange({ at })
  }

  function pickDate(text: string) {
    setDated(text)
    const picked = fromLocalInput(text)
    onChange(picked === undefined ? { clock: '' } : { at: picked })
  }

  return (
    <div className="when">
      {ago && (
        <div className="presets when-chips" role="group" aria-label={`${label}: how long ago`}>
          <button type="button" aria-pressed={value === null} onClick={() => choose(null)}>
            {untouched}
          </button>
          {ago.map((m) => (
            <button key={m} type="button" aria-pressed={value !== null && 'ago' in value && value.ago === m} onClick={() => choose({ ago: m })}>
              {m} min ago
            </button>
          ))}
        </div>
      )}
      <div className="when-row">
        <label htmlFor={id}>{label}</label>
        <input
          id={id}
          type={dated === null ? 'time' : 'datetime-local'}
          value={dated ?? time}
          max={dated === null ? undefined : toLocalInput(now)}
          aria-invalid={unreadable || undefined}
          aria-describedby={described || undefined}
          onChange={(e) => (dated === null ? onChange({ clock: e.target.value }) : pickDate(e.target.value))}
        />
        {day && (
          <span id={`${id}-day`} className="muted">
            {day}
          </span>
        )}
      </div>
      {anyDay && dated === null && (
        <button type="button" className="link strong underline when-day" aria-label={`Another day for ${label}`} onClick={anotherDay}>
          Another day
        </button>
      )}
      {unreadable && (
        <p id={`${id}-error`} className="field-error" role="alert">
          Enter a valid time
        </p>
      )}
    </div>
  )
}
