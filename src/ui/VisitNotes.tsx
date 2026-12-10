import { useEffect, useRef, useState } from 'react'
import { useSpeech } from '../useSpeech'
import { FollowUpSuggestions } from './FollowUpSuggestions'
import { MicButton } from './MicButton'
import { appendPhrase, blankDraft, draftForVisit, draftFromNote, isDirty, noteLimit, toNoteDraft } from './visitNoteDraft'
import type { VisitNoteDraft, VisitNotesProps } from './visitNoteDraft.model'

const FALLBACK_TITLE = 'Visit note'
const TEXT_ROWS = 6
const DATE_FORMAT: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }
const KEEP_DRAFT_MESSAGE = 'Save or cancel this note first.'
const EMPTY_MESSAGE = 'Write or say something first.'
const GONE_MESSAGE = 'This note was removed. Cancel to close it.'

/** Notes written about doctor visits. Spoken phrases are typed into the box; no audio is kept. */
export function VisitNotes(p: Readonly<VisitNotesProps>) {
  const [draft, setDraft] = useState<VisitNoteDraft | null>(null)
  const [problem, setProblem] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [focusTick, setFocusTick] = useState(0)
  const box = useRef<HTMLTextAreaElement>(null)
  const speech = useSpeech(
    (heard) => setDraft((d) => (d ? { ...d, text: appendPhrase(d.text, heard) } : d)),
    setProblem,
  )
  const { startFor, onStarted } = p
  const [seenStart, setSeenStart] = useState<typeof startFor>(undefined)
  const limit = noteLimit(p.notes.find((n) => n.id === draft?.id)?.note ?? '')

  /** Shows a draft and asks the box to take focus once it renders. */
  function show(d: VisitNoteDraft) {
    if (isDirty(draft, p.notes)) {
      setProblem(KEEP_DRAFT_MESSAGE)
      return
    }
    setFocusTick((t) => t + 1)
    setDraft(d)
    setProblem(undefined)
  }

  /** Opens a draft from a tap unless unsaved text would be lost. */
  function open(d: VisitNoteDraft) {
    if (speech.listening) speech.cancel()
    show(d)
  }

  // A visit asked for a note: adjust state while rendering instead of in an effect.
  if (startFor !== seenStart) {
    setSeenStart(startFor)
    if (startFor) show(draftForVisit(startFor))
  }

  const { listening, cancel } = speech
  useEffect(() => {
    if (!startFor) return
    if (listening) cancel()
    onStarted?.()
  }, [startFor, onStarted, listening, cancel])

  useEffect(() => {
    if (focusTick) box.current?.focus()
  }, [focusTick])

  function close() {
    if (speech.listening) speech.cancel()
    setDraft(null)
    setProblem(undefined)
  }

  async function save(d: VisitNoteDraft) {
    const original = d.id ? p.notes.find((n) => n.id === d.id) : undefined
    if (d.id && !original) {
      setProblem(GONE_MESSAGE)
      return
    }
    const event = toNoteDraft(d, Date.now(), original)
    if (!event) {
      setProblem(EMPTY_MESSAGE)
      return
    }
    if (speech.listening) speech.cancel()
    setSaving(true)
    const why = await p.onSave(event, d.id)
    setSaving(false)
    if (why) setProblem(why)
    else close()
  }

  return (
    <section className="card" data-tour="visit-notes">
      <div className="card-head">
        <h3>Visit notes</h3>
        {!draft && (
          <button type="button" className="pill quiet" onClick={() => open(blankDraft())}>
            Add note
          </button>
        )}
      </div>
      {draft && (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            void save(draft)
          }}
        >
          <div className="field">
            <label htmlFor="visit-note-text" className="field-label">
              {draft.visit.title ?? FALLBACK_TITLE}
            </label>
            <textarea
              ref={box}
              id="visit-note-text"
              rows={TEXT_ROWS}
              maxLength={limit}
              readOnly={saving}
              value={draft.text}
              aria-describedby="visit-note-count"
              onChange={(e) => setDraft({ ...draft, text: e.target.value })}
            />
          </div>
          <div className="card-foot">
            <small id="visit-note-count" className="muted">
              {draft.text.length} / {limit}
            </small>
            <MicButton speech={speech} />
          </div>
          {problem && (
            <p className="warning" role="alert">
              {problem}
            </p>
          )}
          <div className="card-foot">
            <button type="button" className="pill quiet" onClick={close} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="pill" disabled={saving}>
              {saving ? 'Saving…' : 'Save note'}
            </button>
          </div>
        </form>
      )}
      {p.notes.length === 0 && !draft && <p className="muted">No visit notes yet.</p>}
      {p.notes.map((n) => (
        <div key={n.id} className="card-foot">
          <div>
            <b>{n.visit.title ?? FALLBACK_TITLE}</b>
            <p className="muted">{new Date(n.at).toLocaleDateString([], DATE_FORMAT)}</p>
            <p>{n.note}</p>
            {p.requestFollowUps && p.onAddReminder && p.reminderRing && (
              <FollowUpSuggestions
                key={n.note}
                note={n.note}
                request={p.requestFollowUps}
                onAdd={p.onAddReminder}
                ringState={p.reminderRing}
              />
            )}
          </div>
          <button type="button" className="pill quiet" aria-label={`Edit note: ${n.visit.title ?? FALLBACK_TITLE}`} onClick={() => open(draftFromNote(n))}>
            Edit
          </button>
        </div>
      ))}
    </section>
  )
}
