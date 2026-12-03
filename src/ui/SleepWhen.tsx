import { useState } from 'react'
import { minutesAgo, sleepLengthWarning, sleepTimeProblem, type SleepPhase } from '../domain/sleepWhen'
import { resolveWhen, type When } from '../domain/when'
import { Sheet, SleepWarning } from './controls'
import { CheckIcon } from './icons'
import { clock } from './kinds'
import type { HeldChip } from './sleepWhen.model'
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
  /** The longest sleep, in hours, saved without a second look. */
  limitH: number
  onPick: (at: number) => void
  onClose: () => void
}

/** "Just now" and the "N min ago" chips. Choices before the sleep began are left out. */
function QuickTimes(p: Readonly<Omit<Props, 'onClose' | 'limitH' | 'onPick'> & { verb: string; held: number | undefined; onChip: (minutes: number) => void }>) {
  const choices = p.agoChoices.filter((m) => sleepTimeProblem(p.phase, minutesAgo(p.now, m), p.now, p.startedAt) === undefined)
  return (
    <fieldset className="presets">
      <legend className="visually-hidden">
        When {p.baby} {p.verb}
      </legend>
      <button type="button" aria-pressed={p.held === 0 || undefined} onClick={() => p.onChip(0)}>
        Just now
      </button>
      {choices.map((m) => (
        <button key={m} type="button" aria-pressed={p.held === m || undefined} onClick={() => p.onChip(m)}>
          {duration(m * 60_000)} ago
        </button>
      ))}
    </fieldset>
  )
}

/** The Save button spells out the time, and the day when it is not today. */
function SaveAt({ at, now, verb, warned, onPick }: Readonly<{ at: number | undefined; now: number; verb: string; warned: boolean; onPick: (at: number) => void }>) {
  const lead = warned ? 'Save anyway:' : 'Save'
  const day = at === undefined ? 'today' : dayWord(at, now)
  return (
    <button type="button" className="pill primary wide tall" disabled={at === undefined} onClick={() => at !== undefined && onPick(at)}>
      <CheckIcon width={20} height={20} /> {lead} {verb} {day === 'today' ? '' : `${day} `}at {at === undefined ? '…' : clock(at)}
    </button>
  )
}

/** Asks when the baby fell asleep or woke, in the same step as tapping Sleep or Wake. */
export function SleepWhen(p: Readonly<Props>) {
  const [when, setWhen] = useState<When | null>(null)
  const at = resolveWhen(when, p.now)
  const problem = sleepTimeProblem(p.phase, at, p.now, p.startedAt)
  const verb = p.phase === 'start' ? 'fell asleep' : 'woke up'
  // Remounts the time field after a chip is held back, so it shows that time.
  const [round, setRound] = useState(0)
  const [chip, setChip] = useState<HeldChip>()
  // Picking another time in the field drops the chip's selected state.
  const held = chip && when && 'at' in when && when.at === chip.at ? chip.minutes : undefined

  const lengthWarning = (time: number) =>
    p.phase === 'end' ? sleepLengthWarning(p.startedAt, time, p.limitH) : sleepLengthWarning(time, p.now, p.limitH)
  const warning = problem === undefined && at !== undefined ? lengthWarning(at) : undefined

  /** A chip saves at once, unless the length needs a second look. Then it is only selected, as a fixed moment. */
  function quickPick(minutes: number) {
    const time = minutesAgo(p.now, minutes)
    if (lengthWarning(time) === undefined) return p.onPick(time)
    setWhen({ at: time })
    setChip({ minutes, at: time })
    setRound((n) => n + 1)
  }

  return (
    <Sheet
      title={p.phase === 'start' ? `${p.baby} fell asleep` : `${p.baby} woke up`}
      onClose={p.onClose}
      footer={<SaveAt at={problem === undefined ? at : undefined} now={p.now} verb={verb} warned={warning !== undefined} onPick={p.onPick} />}
    >
      <div className="stack">
        <p className="muted">
          When did {p.baby} {p.phase === 'start' ? 'fall asleep' : 'wake up'}?
        </p>
        <QuickTimes {...p} onChip={quickPick} verb={verb} held={held} />
        <WhenField key={round} label="Or pick the time" value={when} at={at} now={p.now} onChange={setWhen} anyDay />
        {problem && at !== undefined && (
          <p className="field-error" role="alert">
            {problem}
          </p>
        )}
        <SleepWarning text={warning} />
      </div>
    </Sheet>
  )
}
