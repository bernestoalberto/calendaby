import { useState } from 'react'
import { minutesAgo, sleepTimeProblem, type SleepPhase } from '../domain/sleepWhen'
import { Sheet } from './controls'
import { CheckIcon } from './icons'
import { clock } from './kinds'
import { duration, fromLocalInput, toLocalInput } from './time'

interface Props {
  phase: SleepPhase
  baby: string
  now: number
  /** The sleep being ended, so a wake-up cannot come before it. */
  startedAt?: number
  /** The "N minutes ago" choices, from the database. */
  agoChoices: number[]
  onPick: (at: number) => void
  onClose: () => void
}

/** Asks when the baby fell asleep or woke, in the same step as tapping Sleep or Wake. */
export function SleepWhen(p: Readonly<Props>) {
  const [time, setTime] = useState(toLocalInput(p.now))
  const at = fromLocalInput(time)
  const problem = sleepTimeProblem(p.phase, at, p.now, p.startedAt)
  const verb = p.phase === 'start' ? 'fell asleep' : 'woke up'
  const choices = p.agoChoices.filter((m) => sleepTimeProblem(p.phase, minutesAgo(p.now, m), p.now, p.startedAt) === undefined)

  return (
    <Sheet
      title={p.phase === 'start' ? `${p.baby} fell asleep` : `${p.baby} woke up`}
      onClose={p.onClose}
      footer={
        <button type="button" className="pill primary wide tall" disabled={problem !== undefined} onClick={() => at !== undefined && p.onPick(at)}>
          <CheckIcon width={20} height={20} /> Save {verb} at {at !== undefined && problem === undefined ? clock(at) : '…'}
        </button>
      }
    >
      <div className="stack">
        <p className="muted">When did {p.baby} {verb}?</p>
        <div className="presets" role="group" aria-label={`When ${p.baby} ${verb}`}>
          <button type="button" onClick={() => p.onPick(p.now)}>
            Just now
          </button>
          {choices.map((m) => (
            <button key={m} type="button" onClick={() => p.onPick(minutesAgo(p.now, m))}>
              {duration(m * 60_000)} ago
            </button>
          ))}
        </div>
        <label className="row-field">
          <span>Or pick the time</span>
          <input type="datetime-local" value={time} max={toLocalInput(p.now)} onChange={(e) => setTime(e.target.value)} />
        </label>
        {problem && time && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
      </div>
    </Sheet>
  )
}
