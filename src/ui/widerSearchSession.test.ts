import { describe, expect, it, vi } from 'vitest'
import type { GmailConsentApi, GmailConsentStatus } from '../domain/gmailConsent.model'
import { GRANT_ERROR, REVOKE_ERROR, widerSearchSession } from './widerSearchSession'
import type { WiderSearchState } from './widerSearch.model'

const ON: GmailConsentStatus = { enabled: true }
const OFF: GmailConsentStatus = { enabled: false }
const DOWN = new Error('Server returned 502')

function setup(over: Partial<GmailConsentApi> = {}) {
  const api = {
    read: vi.fn<GmailConsentApi['read']>(over.read ?? (() => Promise.resolve(OFF))),
    grant: vi.fn<GmailConsentApi['grant']>(over.grant ?? (() => Promise.resolve(ON))),
    revoke: vi.fn<GmailConsentApi['revoke']>(over.revoke ?? (() => Promise.resolve(OFF))),
  }
  const states: WiderSearchState[] = []
  const session = widerSearchSession(api, (s) => states.push(s))
  return { api, session, states, last: () => states.at(-1) }
}

describe('widerSearchSession', () => {
  it.each([ON, OFF])('shows what the server stored: %o', async (stored) => {
    const { session, last, api } = setup({ read: () => Promise.resolve(stored) })
    await session.load()
    expect(last()).toEqual({ enabled: stored.enabled, busy: false })
    expect(api.grant).not.toHaveBeenCalled()
  })

  it('leaves the state unknown, not off, when it cannot be read', async () => {
    const { session, last } = setup({ read: () => Promise.reject(DOWN) })
    await session.load()
    expect(last()).toEqual({ enabled: undefined, busy: false })
  })

  it('turns on only after the server says so, and is busy until then', async () => {
    const { session, states } = setup()
    await session.load()
    expect(await session.grant()).toBe(true)
    expect(states.slice(-2)).toEqual([
      { enabled: false, busy: true },
      { enabled: true, busy: false },
    ])
  })

  it('turns off without a grant', async () => {
    const { session, last, api } = setup({ read: () => Promise.resolve(ON) })
    await session.load()
    expect(await session.revoke()).toBe(true)
    expect(last()).toEqual({ enabled: false, busy: false })
    expect(api.grant).not.toHaveBeenCalled()
  })

  it('shows an error and the stored state when a change fails', async () => {
    const grant = setup({ grant: () => Promise.reject(DOWN) })
    await grant.session.load()
    expect(await grant.session.grant()).toBe(false)
    expect(grant.last()).toEqual({ enabled: false, busy: false, error: GRANT_ERROR })

    const revoke = setup({ read: () => Promise.resolve(ON), revoke: () => Promise.reject(DOWN) })
    await revoke.session.load()
    expect(await revoke.session.revoke()).toBe(false)
    expect(revoke.last()).toEqual({ enabled: true, busy: false, error: REVOKE_ERROR })
  })

  it('counts a grant that was stored although its answer was lost', async () => {
    const { session, last, api } = setup({ grant: () => Promise.reject(DOWN) })
    await session.load()
    api.read.mockResolvedValue(ON)
    expect(await session.grant()).toBe(true)
    expect(last()).toEqual({ enabled: true, busy: false })
  })

  it('is unknown when a change fails and the state cannot be read again', async () => {
    const { session, last, api } = setup({ revoke: () => Promise.reject(DOWN) })
    await session.load()
    api.read.mockRejectedValue(DOWN)
    await session.revoke()
    expect(last()).toEqual({ enabled: undefined, busy: false, error: REVOKE_ERROR })
  })

  it('sends one change at a time', async () => {
    const { session, api } = setup()
    await session.load()
    const first = session.grant()
    expect(await session.revoke()).toBe(false)
    expect(await first).toBe(true)
    expect(api.revoke).not.toHaveBeenCalled()
  })

  it('drops an answer that arrives after the account changed', async () => {
    const { session, states } = setup()
    await session.load()
    const pending = session.grant()
    const before = states.length
    session.stop()
    expect(await pending).toBe(false)
    expect(states).toHaveLength(before)
  })
})
