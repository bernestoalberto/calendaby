import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import PLAN from '../../docs/PLAN_GMAIL_HEALTH.md?raw'
import { GMAIL_CONSENT_PARAGRAPHS, GMAIL_CONSENT_TITLE } from '../domain/gmailConsent'
import { ConsentSheet, WiderSearchCard } from './WiderSearchCard'
import type { WiderSearchState } from './widerSearch.model'

const noop = () => undefined

const card = (state: WiderSearchState) => renderToStaticMarkup(<WiderSearchCard state={state} onTurnOn={noop} onTurnOff={noop} onRetry={noop} />)

describe('WiderSearchCard', () => {
  it('shows the stored state as a switch', () => {
    expect(card({ enabled: false, busy: false })).toContain('role="switch"')
    expect(card({ enabled: false, busy: false })).not.toContain('checked')
    expect(card({ enabled: true, busy: false })).toContain('checked')
  })

  it('shows no switch while the state is unknown, and offers another try', () => {
    expect(card({ busy: true })).not.toContain('role="switch"')
    const unknown = card({ busy: false })
    expect(unknown).not.toContain('role="switch"')
    expect(unknown).toContain('Try again')
  })

  it('is disabled while a request is in flight and shows a failure', () => {
    expect(card({ enabled: false, busy: true })).toContain('aria-disabled="true"')
    expect(card({ enabled: false, busy: false, error: 'It failed' })).toContain('It failed')
  })
})

describe('ConsentSheet', () => {
  const html = renderToStaticMarkup(<ConsentSheet onAccept={noop} onClose={noop} />)

  it('shows the approved text word for word', () => {
    const approved = PLAN.slice(PLAN.indexOf('Approved text:'), PLAN.indexOf('## Privacy policy'))
    const lines = approved.split(/\r?\n/).filter((l) => l.startsWith('> ')).map((l) => l.slice(2))
    expect([`**${GMAIL_CONSENT_TITLE}**`, ...GMAIL_CONSENT_PARAGRAPHS]).toEqual(lines.slice(0, -1))
    expect(html).toContain(GMAIL_CONSENT_TITLE)
    for (const text of GMAIL_CONSENT_PARAGRAPHS) expect(html).toContain(text.replaceAll("'", '&#x27;'))
  })

  it('links the privacy policy and preselects nothing', () => {
    expect(html).toMatch(/<a href="\/privacy\.html"[^>]*>Privacy Policy<\/a>/)
    expect(html).toContain('>Turn on<')
    expect(html).toContain('>Not now<')
    expect(html).not.toContain('<input')
    expect(html).not.toContain('autofocus')
  })
})
