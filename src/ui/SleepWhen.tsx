import { useState } from 'react'
import { minutesAgo, sleepTimeProblem, type SleepPhase } from '../domain/sleepWhen'
import { resolveWhen, type When } from '../domain/when'
import { Sheet } from './controls'
import { CheckIcon } from './icons'
import { clock } from './kinds'
import { dayWord, duration } from './time'
import { WhenField } from './WhenField'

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

/** "Just now" and the "N min ago" chips, which save at once. Choices before the sleep began are left out. */
function QuickTimes(p: Readonly<Omit<Props, 'onClose'> & { verb: string }>) {
  const choices = p.agoChoices.filter((m) => sleepTimeProblem(p.phase, minutesAgo(p.now, m), p.now, p.startedAt) === undefined)
  return (
    <fieldset className="presets">
      <legend className="visually-hidden">
        When {p.baby} {p.verb}
      </legend>
      <button type="button" onClick={() => p.onPick(p.now)}>
        Just now
      </button>
      {choices.map((m) => (
        <button key={m} type="button" onClick={() => p.onPick(minutesAgo(p.now, m))}>
          {duration(m * 60_000)} ago
        </button>
      ))}
    </fieldset>
  )
}

/** The Save button spells out the time, and the day when it is not today. */
function SaveAt({ at, now, verb, onPick }: Readonly<{ at: number | undefined; now: number; verb: string; onPick: (at: number) => void }>) {
  const day = at === undefined ? 'today' : dayWord(at, now)
  return (
    <button type="button" className="pill primary wide tall" disabled={at === undefined} onClick={() => at !== undefined && onPick(at)}>
      <CheckIcon width={20} height={20} /> Save {verb} {day === 'today' ? '' : `${day} `}at {at === undefined ? '…' : clock(at)}
    </button>
  )
}

/** Asks when the baby fell asleep or woke, in the same step as tapping Sleep or Wake. */
export function SleepWhen(p: Readonly<Props>) {
  const [when, setWhen] = useState<When | null>(null)
  const at = resolveWhen(when, p.now)
  const problem = sleepTimeProblem(p.phase, at, p.now, p.startedAt)
  const verb = p.phase === 'start' ? 'fell asleep' : 'woke up'

  return (
    <Sheet
      title={p.phase === 'start' ? `${p.baby} fell asleep` : `${p.baby} woke up`}
      onClose={p.onClose}
      footer={<SaveAt at={problem === undefined ? at : undefined} now={p.now} verb={verb} onPick={p.onPick} />}
    >
      <div className="stack">
        <p className="muted">When did {p.baby} {verb}?</p>
        <QuickTimes {...p} verb={verb} />
        <WhenField label="Or pick the time" value={when} at={at} now={p.now} onChange={setWhen} anyDay />
        {problem && at !== undefined && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
      </div>
    </Sheet>
  )
}
