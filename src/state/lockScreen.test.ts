import { describe, expect, it, vi } from 'vitest'
import type { LockScreenChoice } from '../notifications.model'
import { createAppStateStore } from './appStateStore'
import { hydrateLockScreen, saveLockScreenChoice } from './lockScreen'

const ROWS: LockScreenChoice[] = [
  { id: 'show', label: 'Show', hint: '', sort: 0, genericTitle: null, genericBody: null },
  { id: 'hide', label: 'Hide', hint: '', sort: 1, genericTitle: 'Calendaby', genericBody: 'You have a reminder' },
  { id: 'off', label: 'Off', hint: '', sort: 2, genericTitle: null, genericBody: null },
]

function setup(start: string | undefined) {
  const settings = new Map<string, string>()
  if (start) settings.set('lockScreen', start)
  const store = {
    setting: (k: string) => settings.get(k),
    setSetting: vi.fn(async (k: string, v: string) => void settings.set(k, v)),
    lockScreenChoices: () => ROWS,
  }
  const state = createAppStateStore()
  const reschedule = vi.fn(async (_stricter: boolean) => undefined)
  hydrateLockScreen(store, state)
  return { store, state, reschedule, settings }
}

describe('lock screen choice', () => {
  it('hydrates from the store, and a missing value reads as off', () => {
    expect(setup('hide').state.getSnapshot().lockScreen).toBe('hide')
    expect(setup(undefined).state.getSnapshot().lockScreen).toBe('off')
  })

  it.each([
    ['show', 'hide', true],
    ['hide', 'off', true],
    ['show', 'off', true],
    ['off', 'hide', false],
    ['hide', 'show', false],
    ['off', 'show', false],
  ])('from %s to %s asks for stricter=%s', async (from, to, stricter) => {
    const { store, state, reschedule, settings } = setup(from)
    await saveLockScreenChoice(to, { store, state, reschedule })
    expect(settings.get('lockScreen')).toBe(to)
    expect(state.getSnapshot().lockScreen).toBe(to)
    expect(reschedule).toHaveBeenCalledWith(stricter)
  })

  it('ignores an unknown choice', async () => {
    const { store, state, reschedule } = setup('show')
    await saveLockScreenChoice('loud', { store, state, reschedule })
    expect(store.setSetting).not.toHaveBeenCalled()
    expect(reschedule).not.toHaveBeenCalled()
  })

  it('shows a toast and offers a retry when the alerts could not be updated, and a retry clears it', async () => {
    const { store, state, reschedule } = setup('show')
    reschedule.mockRejectedValueOnce(new Error('boom'))
    await saveLockScreenChoice('off', { store, state, reschedule })
    expect(state.getSnapshot().toast?.text).toMatch(/try again/i)
    expect(state.getSnapshot().lockScreen).toBe('off')
    expect(state.getSnapshot().lockScreenRetry).toBe(true)

    await saveLockScreenChoice('off', { store, state, reschedule })
    expect(reschedule).toHaveBeenLastCalledWith(true)
    expect(state.getSnapshot().lockScreenRetry).toBe(false)
  })

  it('a failed save shows "not saved" and keeps the old choice', async () => {
    const { store, state, reschedule } = setup('show')
    store.setSetting.mockRejectedValueOnce(new Error('disk'))
    await saveLockScreenChoice('off', { store, state, reschedule })
    expect(state.getSnapshot().toast?.text).toMatch(/not saved/i)
    expect(state.getSnapshot().lockScreen).toBe('show')
    expect(reschedule).not.toHaveBeenCalled()
  })
})
