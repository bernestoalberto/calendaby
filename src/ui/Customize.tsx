import { useState } from 'react'
import { LOG_GAP_CHOICES, parseLogGap, type LogGapSetting } from '../domain/logReminder'
import { OPTION_LISTS, parseSwatch, type ListId } from '../domain/options'
import { parseSleepLimit } from '../domain/sleepWhen'

interface Props {
  lists: Record<ListId, string[]>
  sleepGoalHours: number
  onSleepGoal: (hours: number) => void
  sleepLimitH: number
  onSleepLimit: (hours: number) => void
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
        <span className="field-label">Remind me when nothing is logged for</span>
        <select value={String(p.logGap)} onChange={(e) => p.onLogGap(parseLogGap(e.target.value))}>
          {LOG_GAP_CHOICES.map((c) => (
            <option key={c} value={String(c)}>
              {c === 'auto' ? 'Learn from our logs' : c === 'off' ? 'Never' : `${c} hours`}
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
