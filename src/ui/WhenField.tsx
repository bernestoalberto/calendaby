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
  /** Offers one button back to the untouched time, shown only once the time was changed. */
  resettable?: boolean
  /** Offers a full date and time for entries older than yesterday. */
  anyDay?: boolean
}

function AgoChips({ label, value, ago, untouched, onPick }: Readonly<{ label: string; value: When | null; ago: number[]; untouched: string; onPick: (value: When | null) => void }>) {
  const chosen = value !== null && 'ago' in value ? value.ago : undefined
  return (
    <fieldset className="presets when-chips">
      <legend className="visually-hidden">{label}: how long ago</legend>
      <button type="button" aria-pressed={value === null} onClick={() => onPick(null)}>
        {untouched}
      </button>
      {ago.map((m) => (
        <button key={m} type="button" aria-pressed={chosen === m} onClick={() => onPick({ ago: m })}>
          {m} min ago
        </button>
      ))}
    </fieldset>
  )
}

/** What the box holds: the typed text while a clock time is chosen, otherwise the time that choice means. */
function timeText(value: When | null, at: number | undefined): string {
  if (value !== null && 'clock' in value) return value.clock
  return at === undefined ? '' : toLocalInput(at).slice(11)
}

/** The ids that describe the box: the day beside it and the error under it. */
function describedBy(id: string, hasDay: boolean, unreadable: boolean): string | undefined {
  return [hasDay && `${id}-day`, unreadable && `${id}-error`].filter(Boolean).join(' ') || undefined
}

/** Whether only the time is asked (null) or the full date and time, and what each action does to the choice. */
function useDated(at: number | undefined, onChange: (value: When | null) => void) {
  const [dated, setDated] = useState<string | null>(null)
  return {
    dated,
    choose(next: When | null) {
      setDated(null)
      onChange(next)
    },
    anotherDay() {
      setDated(at === undefined ? '' : toLocalInput(at))
      // Pinned, so the moment on screen stops following the clock.
      if (at !== undefined) onChange({ at })
    },
    type(text: string) {
      if (dated === null) return onChange({ clock: text })
      setDated(text)
      const picked = fromLocalInput(text)
      onChange(picked === undefined ? { clock: '' } : { at: picked })
    },
  }
}

interface BoxProps {
  id: string
  label: string
  dated: string | null
  value: When | null
  at: number | undefined
  now: number
  unreadable: boolean
  onType: (text: string) => void
}

/** The label, the box and, beside a bare time, the day it landed on. */
function WhenRow({ id, label, dated, value, at, now, unreadable, onType }: Readonly<BoxProps>) {
  const timeOnly = dated === null
  const day = timeOnly && at !== undefined ? dayWord(at, now) : undefined
  return (
    <div className="when-row">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={timeOnly ? 'time' : 'datetime-local'}
        value={dated ?? timeText(value, at)}
        max={timeOnly ? undefined : toLocalInput(now)}
        aria-invalid={unreadable || undefined}
        aria-describedby={describedBy(id, day !== undefined, unreadable)}
        onChange={(e) => onType(e.target.value)}
      />
      {day && (
        <span id={`${id}-day`} className="muted">
          {day}
        </span>
      )}
    </div>
  )
}

export function WhenField({ label, value, at, now, onChange, ago, untouched = 'Now', resettable, anyDay }: Readonly<Props>) {
  const id = useId()
  const { dated, choose, anotherDay, type } = useDated(at, onChange)
  const unreadable = value !== null && at === undefined

  return (
    <div className="when">
      {ago && <AgoChips label={label} value={value} ago={ago} untouched={untouched} onPick={choose} />}
      <WhenRow id={id} label={label} dated={dated} value={value} at={at} now={now} unreadable={unreadable} onType={type} />
      {resettable && value !== null && (
        <button type="button" className="pill when-reset" aria-label={`${untouched} for ${label}`} onClick={() => {
            choose(null)
            document.getElementById(id)?.focus()
          }}>
          {untouched}
        </button>
      )}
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
