import type { GmailConsentApi } from '../domain/gmailConsent.model'
import type { WiderSearchSession, WiderSearchState } from './widerSearch.model'

export const GRANT_ERROR = "Couldn't turn on Wider health search. Try again."
export const REVOKE_ERROR = "Couldn't turn off Wider health search. Try again."

/** Follows one account's consent on the server. The state is only ever what the server said, or unknown. */
export function widerSearchSession(api: GmailConsentApi, onChange: (state: WiderSearchState) => void): WiderSearchSession {
  let state: WiderSearchState = { busy: false }
  let stopped = false

  function show(next: WiderSearchState) {
    if (stopped) return
    state = next
    onChange(next)
  }

  async function stored(): Promise<boolean | undefined> {
    try {
      return (await api.read()).enabled
    } catch (err) {
      // Shown on the screen as unknown, with a way to try again.
      console.warn('Wider health search state unavailable', err)
      return undefined
    }
  }

  async function change(send: () => Promise<unknown>, wanted: boolean, error: string): Promise<boolean> {
    if (stopped || state.busy) return false
    show({ enabled: state.enabled, busy: true })
    let enabled: boolean | undefined = wanted
    try {
      await send()
    } catch (err) {
      console.warn('Wider health search change failed', err)
      // The change may have been stored although its answer was lost, so ask instead of assuming.
      enabled = await stored()
    }
    const done = enabled === wanted
    show(done ? { enabled, busy: false } : { enabled, busy: false, error })
    return done && !stopped
  }

  return {
    async load() {
      if (stopped || state.busy) return
      show({ busy: true })
      show({ enabled: await stored(), busy: false })
    },
    grant: () => change(api.grant, true, GRANT_ERROR),
    revoke: () => change(api.revoke, false, REVOKE_ERROR),
    stop() {
      stopped = true
    },
  }
}
