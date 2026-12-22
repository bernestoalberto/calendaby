import { useId, useState } from 'react'
import { LOG_GAP_CHOICES, parseLogGap, type LogGapSetting } from '../domain/logReminder'
import { OPTION_LISTS, parseSwatch, type ListId } from '../domain/options'
import { parseClockMin } from '../domain/schedule'
import { FEED_MAX_CEILING, parseFeedMaxInput, SMALLEST_FEED_MAX } from '../domain/feedMax'
import type { FeedMax } from '../domain/feedMax.model'
import { parseSleepLimit } from '../domain/sleepWhen'
import type { Unit } from './time'

interface Props {
  lists: Record<ListId, string[]>
  sleepGoalHours: number
  onSleepGoal: (hours: number) => void
  sleepLimitH: number
  onSleepLimit: (hours: number) => void
  feedMax: FeedMax
  /** Local HH:MM Today's totals, the handoff and the widget count the day from. */
  countFrom: string
  onCountFrom: (value: string) => void
  onFeedMax: (unit: Unit, value: number) => void
  /** The goal follows the baby's age and recent log instead of the number below. */
  sleepAuto: boolean
  onSleepAuto: (auto: boolean) => void
  logGap: LogGapSetting
  onLogGap: (next: LogGapSetting) => void
  /** Resolves to a message when the value is refused, otherwise nothing. */
  onAdd: (list: ListId, value: string) => Promise<string | undefined>
  onRemove: (list: ListId, value: string) => void
  onRestore: (list: ListId) => void
}

const logGapLabel = (c: LogGapSetting): string => {
  if (c === 'auto') return 'Learn from our logs'
  return c === 'off' ? 'Never' : `${c} hours`
}

/** Where the arrows start: the floor is a multiple of the step, so the stored limits sit on a step. */
const FEED_MAX_STEP: Record<Unit, number> = { oz: 0.5, ml: 10 }
const FEED_MAX_UNIT_LABEL: Record<Unit, string> = { oz: 'oz', ml: 'mL' }

function FeedMaxField({ unit, label, feedMax, onFeedMax }: Readonly<Pick<Props, 'feedMax' | 'onFeedMax'> & { unit: Unit; label: string }>) {
  const problemId = useId()
  // What is typed until it is saved or refused; undefined means the box shows the saved limit.
  const [draft, setDraft] = useState<string>()
  const [problem, setProblem] = useState<string>()

  function commit(raw: string) {
    const value = parseFeedMaxInput(raw, unit)
    if (value === undefined) {
      setProblem(`Enter ${SMALLEST_FEED_MAX[unit]} to ${FEED_MAX_CEILING[unit]} ${FEED_MAX_UNIT_LABEL[unit]}. The limit stays at ${feedMax[unit]}.`)
      return
    }
    setProblem(undefined)
    setDraft(undefined)
    onFeedMax(unit, value)
  }

  return (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        min={SMALLEST_FEED_MAX[unit]}
        max={FEED_MAX_CEILING[unit]}
        step={FEED_MAX_STEP[unit]}
        value={draft ?? String(feedMax[unit])}
        aria-invalid={problem !== undefined}
        aria-describedby={problem ? problemId : undefined}
        onChange={(e) => {
          setDraft(e.target.value)
          setProblem(undefined)
        }}
        onBlur={(e) => commit(e.target.value)}
      />
      {problem && (
        <span id={problemId} className="warning" role="alert">
          {problem}
        </span>
      )}
    </label>
  )
}

function ListEditor({ id, label, hint, lists, onAdd, onRemove, onRestore }: Readonly<Pick<Props, 'lists' | 'onAdd' | 'onRemove' | 'onRestore'> & { id: ListId; label: string; hint: string }>) {
  const [draft, setDraft] = useState('')
  const [problem, setProblem] = useState<string>()

  async function add() {
    const refused = await onAdd(id, draft)
    setProblem(refused)
    if (!refused) setDraft('')
  }

  return (
    <details className="section-style">
      <summary>
        <span>
          <b>{label}</b>
          <small className="muted">{hint}</small>
        </span>
        <small className="muted">{lists[id].length}</small>
      </summary>
      <div className="chips">
        {lists[id].map((value) => (
          <button key={value} type="button" className="chip" aria-label={`Remove ${value}`} onClick={() => onRemove(id, value)}>
            {id === 'swatches' ? parseSwatch(value).name : value} ×
          </button>
        ))}
      </div>
      <label className="field">
        <span className="field-label">Add</span>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void add()}
          placeholder={id === 'swatches' ? 'Name|#rrggbb' : undefined}
        />
      </label>
      {problem && <p className="warning">{problem}</p>}
      <div className="card-foot">
        <button type="button" className="link" disabled={!draft.trim()} onClick={() => void add()}>
          Add
        </button>
        <button type="button" className="link" onClick={() => onRestore(id)}>
          Restore the originals
        </button>
      </div>
    </details>
  )
}

/** Everything a parent can reshape without a new app version: the quick-pick lists, the sleep goal and the quiet-stretch reminder. */
export function Customize(p: Readonly<Props>) {
  return (
    <section className="card">
      <div className="card-head">
        <h3>Quick picks &amp; goals</h3>
      </div>
      <p className="muted">Change the choices you see when logging. They stay on this phone.</p>
      <label className="field">
        <span className="field-label">
          <input type="checkbox" checked={p.sleepAuto} onChange={(e) => p.onSleepAuto(e.target.checked)} /> Set the sleep goal for me (by age and the last few days)
        </span>
      </label>
      <label className="field">
        <span className="field-label">Daily sleep goal (hours){p.sleepAuto ? ', used when the automatic goal is off' : ''}</span>
        <input
          type="number"
          inputMode="decimal"
          min={1}
          max={24}
          // Keyed by the value, so a goal synced from the other parent replaces what is shown.
          key={p.sleepGoalHours}
          defaultValue={p.sleepGoalHours}
          onBlur={(e) => {
            const hours = Number(e.target.value)
            if (hours >= 1 && hours <= 24) p.onSleepGoal(hours)
          }}
        />
      </label>
      <label className="field">
        <span className="field-label">Longest sleep before a warning (hours)</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={24}
          step={1}
          defaultValue={p.sleepLimitH}
          onBlur={(e) => {
            const hours = parseSleepLimit(e.target.value)
            if (hours === undefined) e.target.value = String(p.sleepLimitH)
            else p.onSleepLimit(hours)
          }}
        />
      </label>
      <label className="field">
        <span className="field-label">Count the day from</span>
        <input
          type="time"
          defaultValue={p.countFrom}
          onBlur={(e) => {
            if (parseClockMin(e.target.value) === undefined) e.target.value = p.countFrom
            else if (e.target.value !== p.countFrom) p.onCountFrom(e.target.value)
          }}
        />
        <small className="muted">Today&apos;s totals, the handoff and the widget start here instead of midnight. Midnight is 00:00.</small>
      </label>
      <FeedMaxField unit="oz" label="Largest bottle (oz)" {...p} />
      <FeedMaxField unit="ml" label="Largest bottle (mL)" {...p} />
      <label className="field">
        <span className="field-label">Remind me when nothing is logged for</span>
        <select value={String(p.logGap)} onChange={(e) => p.onLogGap(parseLogGap(e.target.value))}>
          {LOG_GAP_CHOICES.map((c) => (
            <option key={c} value={String(c)}>
              {logGapLabel(c)}
            </option>
          ))}
        </select>
      </label>
      {OPTION_LISTS.map((l) => (
        <ListEditor key={l.id} id={l.id} label={l.label} hint={l.hint} lists={p.lists} onAdd={p.onAdd} onRemove={p.onRemove} onRestore={p.onRestore} />
      ))}
    </section>
  )
}
