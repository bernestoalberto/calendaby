import { useId, useRef, useState } from 'react'
import { followUpErrorMessage, isAlreadyAdded, isComplete, toFollowUpForm, toReminderDraft } from './followUpForm'
import type { FollowUpForm, FollowUpRowState, FollowUpSuggestionsProps, SuggestionRowData, SuggestionRowProps } from './followUpForm.model'
import { reminderWarnings } from './reminderDrafts'

const LOCAL_ONLY_LINE = 'Reminders stay on this phone.'
const NONE_FOUND = 'No follow-ups found in this note.'
const EDITING: FollowUpRowState = { kind: 'editing' }
const ADDED: FollowUpRowState = { kind: 'added' }

/** One suggestion: date and time stay empty unless the note stated them; nothing is saved until "Add reminder". */
function SuggestionRow({ form, state, warnings, onChange, onAdd }: Readonly<SuggestionRowProps>) {
  const id = useId()
  if (state.kind === 'added') {
    return (
      <div className="stack">
        <p className="muted">Added: {form.text.trim()}</p>
        {warnings.map((line) => (
          <p key={line} className="warning">
            {line}
          </p>
        ))}
      </div>
    )
  }
  const saving = state.kind === 'saving'
  return (
    <div className="stack">
      <label htmlFor={`${id}-text`}>Reminder</label>
      <input id={`${id}-text`} value={form.text} disabled={saving} onChange={(e) => onChange({ ...form, text: e.target.value })} />
      <div className="card-foot">
        {form.repeat === 'once' && (
          <label>
            Date <input type="date" value={form.date} disabled={saving} onChange={(e) => onChange({ ...form, date: e.target.value })} />
          </label>
        )}
        <label>
          Time <input type="time" value={form.time} disabled={saving} onChange={(e) => onChange({ ...form, time: e.target.value })} />
        </label>
        <small className="muted">{form.repeat === 'daily' ? 'Every day' : 'Once'}</small>
      </div>
      {state.kind === 'failed' && (
        <p className="warning" role="alert">
          {state.reason}
        </p>
      )}
      <button type="button" className="pill" disabled={!isComplete(form) || saving} onClick={onAdd}>
        {saving ? 'Adding…' : 'Add reminder'}
      </button>
    </div>
  )
}

/** "Suggest reminders" for a saved visit note: the server proposes, the parent reviews and adds each one. */
export function FollowUpSuggestions(p: Readonly<FollowUpSuggestionsProps>) {
  const [rows, setRows] = useState<SuggestionRowData[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [problem, setProblem] = useState<string>()
  // Reminders added from this note, so asking again never offers one of them as addable twice.
  const added = useRef<FollowUpForm[]>([])
  const batch = useId()
  const warnings = reminderWarnings(p.ringState)

  async function suggest() {
    setLoading(true)
    setProblem(undefined)
    try {
      const found = await p.request(p.note, new Date())
      const stamp = Date.now()
      setRows(
        found.map((f, i) => {
          const form = toFollowUpForm(f)
          return { key: `${batch}-${stamp}-${i}`, form, state: isAlreadyAdded(form, added.current) ? ADDED : EDITING }
        }),
      )
    } catch (err: unknown) {
      setProblem(followUpErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const patch = (key: string, change: Partial<SuggestionRowData>) =>
    setRows((all) => all?.map((r) => (r.key === key ? { ...r, ...change } : r)) ?? null)

  async function add(row: SuggestionRowData) {
    const draft = toReminderDraft(row.form)
    if (!draft) return
    patch(row.key, { state: { kind: 'saving' } })
    const result = await p.onAdd(draft)
    if (result.ok) added.current = [...added.current, row.form]
    patch(row.key, { state: result.ok ? ADDED : { kind: 'failed', reason: result.reason } })
  }

  return (
    <div className="stack">
      <button type="button" className="pill quiet" disabled={loading} onClick={() => void suggest()}>
        {loading ? 'Reading note…' : 'Suggest reminders'}
      </button>
      {problem && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
      {rows?.length === 0 && <p className="muted">{NONE_FOUND}</p>}
      {rows?.map((r) => (
        <SuggestionRow
          key={r.key}
          form={r.form}
          state={r.state}
          warnings={warnings}
          onChange={(form) => patch(r.key, { form, state: EDITING })}
          onAdd={() => void add(r)}
        />
      ))}
      {rows && rows.length > 0 && <small className="muted">{LOCAL_ONLY_LINE}</small>}
    </div>
  )
}
