import type { ChangeEvent } from 'react'
import { GMAIL_CONSENT_PARAGRAPHS, GMAIL_CONSENT_TITLE } from '../domain/gmailConsent'
import { Sheet } from './controls'
import { PRIVACY_URL } from './legalLinks'
import type { ConsentSheetProps, WiderSearchCardProps } from './widerSearch.model'

const LABEL = 'Wider health search'
const HINT = 'Also look in Gmail for therapy, pharmacy, dental and other health appointments.'
const CHECKING_TEXT = 'Checking Wider health search…'
const UNKNOWN_TEXT = "Couldn't check whether Wider health search is on."

/** The switch, shown only when the server has said whether the wider search is on. */
export function WiderSearchCard({ state, onTurnOn, onTurnOff, onRetry }: Readonly<WiderSearchCardProps>) {
  const { enabled, busy, error } = state

  function toggle(e: ChangeEvent<HTMLInputElement>) {
    if (busy) return
    // Safari does not focus a tapped checkbox, and the consent sheet hands focus back to whatever had it.
    e.currentTarget.focus()
    if (enabled) onTurnOff()
    else onTurnOn()
  }

  // Held in a variable so the label rule (S6853) can see the text; it only looks two levels deep.
  const text = (
    <>
      <b>{LABEL}</b>
      <small className="muted">{HINT}</small>
    </>
  )
  return (
    <section className="card">
      {enabled !== undefined && (
        <label className="feature-row">
          <span>{text}</span>
          {/* aria-disabled, not disabled: a disabled control would lose keyboard focus during the request. */}
          <input type="checkbox" role="switch" checked={enabled} aria-disabled={busy} onChange={toggle} />
        </label>
      )}
      {enabled === undefined && busy && <p className="muted">{CHECKING_TEXT}</p>}
      {enabled === undefined && !busy && (
        <div className="card-foot">
          <p className="muted">{UNKNOWN_TEXT}</p>
          <button type="button" className="pill quiet" onClick={onRetry}>
            Try again
          </button>
        </div>
      )}
      {error && (
        <p className="warning" role="alert">
          {error}
        </p>
      )}
    </section>
  )
}

/** The approved consent text. Only "Turn on" agrees; every other way out records nothing. */
export function ConsentSheet({ onAccept, onClose }: Readonly<ConsentSheetProps>) {
  return (
    <Sheet
      title={GMAIL_CONSENT_TITLE}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="pill primary wide" onClick={onAccept}>
            Turn on
          </button>
          <button type="button" className="pill quiet wide" onClick={onClose}>
            Not now
          </button>
        </>
      }
    >
      <div className="stack">
        {GMAIL_CONSENT_PARAGRAPHS.map((text) => (
          <p key={text}>{text}</p>
        ))}
        <p>
          <a href={PRIVACY_URL} target="_blank" rel="noopener noreferrer">
            Privacy Policy
          </a>
        </p>
      </div>
    </Sheet>
  )
}
