import { useId, useState, type SyntheticEvent } from 'react'
import { callBackend } from '../agents/remote'
import { FEEDBACK_BODY_MAX, FEEDBACK_TITLE_MAX, FeedbackInputSchema } from '../domain/feedback'
import type { FeedbackSend } from './feedbackForm.model'

const SENT_MESSAGE = 'Thank you, your feedback was sent.'
const NOT_SENT_MESSAGE = 'Could not send your feedback. Try again in a moment.'
const COUNTER_FROM = 0.8

const sendToBackend: FeedbackSend = (input) => callBackend('sendFeedback', input)

/** A short note to the owner: a title and a message. Needs a sign-in; the server keeps it for the owner to read. */
export function FeedbackForm({ signedIn, send = sendToBackend }: Readonly<{ signedIn: boolean; send?: FeedbackSend }>) {
  const id = useId()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string>()
  const [sent, setSent] = useState(false)

  if (!signedIn) return <p className="muted">Sign in under Account to send feedback.</p>

  /** Typing starts a new draft, so the last send's thank-you no longer applies. */
  function edit(set: (value: string) => void, value: string) {
    set(value)
    setSent(false)
  }

  async function submit(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const input = FeedbackInputSchema.safeParse({ title, body })
    if (!input.success) {
      setProblem('Add a title and a message.')
      return
    }
    setProblem(undefined)
    setSent(false)
    setSending(true)
    try {
      await send(input.data)
      setTitle('')
      setBody('')
      setSent(true)
    } catch (err) {
      setProblem(err instanceof Error && err.message ? err.message : NOT_SENT_MESSAGE)
    } finally {
      setSending(false)
    }
  }

  return (
    <form noValidate onSubmit={(e) => void submit(e)} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`}>Send feedback</h3>
      <label className="field" htmlFor={`${id}-title`}>
        <span className="field-label">Title</span>
        <input
          id={`${id}-title`}
          name="title"
          value={title}
          required
          maxLength={FEEDBACK_TITLE_MAX}
          aria-invalid={problem !== undefined && title.trim() === ''}
          onChange={(e) => edit(setTitle, e.target.value)}
        />
      </label>
      <label className="field" htmlFor={`${id}-body`}>
        <span className="field-label">Message</span>
        <textarea
          id={`${id}-body`}
          name="body"
          rows={4}
          value={body}
          required
          maxLength={FEEDBACK_BODY_MAX}
          aria-describedby={`${id}-count`}
          aria-invalid={problem !== undefined && body.trim() === ''}
          onChange={(e) => edit(setBody, e.target.value)}
        />
      </label>
      <p id={`${id}-count`} className="muted small">
        {body.length >= FEEDBACK_BODY_MAX * COUNTER_FROM ? `${body.length} of ${FEEDBACK_BODY_MAX} characters. ` : ''}
        Your account is attached so we can reply. Nothing about your baby is sent.
      </p>
      {problem && (
        <p className="warning" role="alert">
          {problem}
        </p>
      )}
      <output className="muted">{sent ? SENT_MESSAGE : ''}</output>
      <div className="card-foot">
        <button type="submit" className="pill primary" disabled={sending}>
          {sending ? 'Sending…' : 'Send feedback'}
        </button>
      </div>
    </form>
  )
}
