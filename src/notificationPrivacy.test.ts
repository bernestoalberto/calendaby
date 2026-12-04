import { afterEach, describe, expect, it } from 'vitest'
import type { LockScreenChoice, LockScreenSource } from './notifications.model'
import { applyLockScreenPolicy, bindNotificationPrivacy, currentPolicy, unbindNotificationPrivacy } from './notificationPrivacy'

const ROWS: LockScreenChoice[] = [
  { id: 'show', label: 'Show details', hint: '', sort: 0, genericTitle: null, genericBody: null },
  { id: 'hide', label: 'Hide details', hint: '', sort: 1, genericTitle: 'Calendaby', genericBody: 'You have a reminder' },
  { id: 'off', label: 'Keep off', hint: '', sort: 2, genericTitle: null, genericBody: null },
]

const source = (value: string | undefined, rows: LockScreenChoice[] = ROWS): LockScreenSource => ({
  setting: (key) => (key === 'lockScreen' ? value : undefined),
  lockScreenChoices: () => rows,
})

afterEach(() => unbindNotificationPrivacy())

describe('currentPolicy', () => {
  it('is undefined while unbound or without rows', () => {
    expect(currentPolicy()).toBeUndefined()
    bindNotificationPrivacy(source('show', []))
    expect(currentPolicy()).toBeUndefined()
  })

  it('reads show, hide and off', () => {
    bindNotificationPrivacy(source('show'))
    expect(currentPolicy()).toEqual({ mode: 'show' })
    bindNotificationPrivacy(source('hide'))
    expect(currentPolicy()).toEqual({ mode: 'hide', genericTitle: 'Calendaby', genericBody: 'You have a reminder' })
    bindNotificationPrivacy(source('off'))
    expect(currentPolicy()).toEqual({ mode: 'off' })
  })

  it('falls back to off for a missing or invalid value, and for hide without both texts', () => {
    bindNotificationPrivacy(source(undefined))
    expect(currentPolicy()).toEqual({ mode: 'off' })
    bindNotificationPrivacy(source('loud'))
    expect(currentPolicy()).toEqual({ mode: 'off' })
    bindNotificationPrivacy(source('hide', ROWS.map((r) => (r.id === 'hide' ? { ...r, genericBody: null } : r))))
    expect(currentPolicy()).toEqual({ mode: 'off' })
  })
})

describe('applyLockScreenPolicy', () => {
  it('keeps the text for show and off and replaces it for hide', () => {
    expect(applyLockScreenPolicy('Mia: nap', 'In 10 min', { mode: 'show' })).toEqual({ title: 'Mia: nap', body: 'In 10 min', extra: { lockScreen: 'show' } })
    expect(applyLockScreenPolicy('Mia: nap', 'In 10 min', { mode: 'off' }).extra).toEqual({ lockScreen: 'off' })
    expect(applyLockScreenPolicy('Mia: nap', 'In 10 min', { mode: 'hide', genericTitle: 'Calendaby', genericBody: 'You have a reminder' })).toEqual({
      title: 'Calendaby',
      body: 'You have a reminder',
      extra: { lockScreen: 'hide' },
    })
  })
})
