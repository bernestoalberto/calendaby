import { describe, expect, it } from 'vitest'
import { SLEEP_NOTIFIED_KEEP, sleepAnnouncement } from './sleepAnnounce.js'
import type { SleepAnnounceInput } from './sleepAnnounce.model.js'
import type { SleepIssue } from './sleepIssues.js'

const problem = (key: string): SleepIssue => ({ key, kind: 'orphan_end', eventIds: [key], at: 0, message: `message ${key}` })

const input = (over: Partial<SleepAnnounceInput> = {}): SleepAnnounceInput => ({
  loaded: true,
  problems: [problem('a')],
  announced: new Set(),
  reminders: true,
  access: 'granted',
  featureOn: true,
  ...over,
})

describe('sleepAnnouncement', () => {
  it('waits for the alert settings without marking anything', () => {
    const announced = new Set<string>()
    expect(sleepAnnouncement(input({ loaded: false, announced }))).toBeUndefined()
    expect(announced.size).toBe(0)
    expect(sleepAnnouncement(input({ announced }))?.message).toBe('message a')
    expect(announced.size).toBe(0)
  })

  it.each<Partial<SleepAnnounceInput>>([
    { reminders: false },
    { access: 'denied' },
    { access: 'prompt' },
    { access: 'unsupported' },
    { featureOn: false },
  ])('marks without a message for %o, and does not announce it later', (off) => {
    const first = sleepAnnouncement(input(off))
    expect(first).toEqual({ announced: ['a'], saved: ['a'], message: undefined })
    expect(sleepAnnouncement(input({ announced: new Set(first?.announced) }))).toBeUndefined()
  })

  it('returns nothing without a fresh problem', () => {
    expect(sleepAnnouncement(input({ problems: [] }))).toBeUndefined()
    expect(sleepAnnouncement(input({ announced: new Set(['a']) }))).toBeUndefined()
  })

  it('saves only the newest keys and keeps all of them in memory', () => {
    const old = Array.from({ length: SLEEP_NOTIFIED_KEEP }, (_, i) => `old${i}`)
    const result = sleepAnnouncement(input({ announced: new Set(old) }))
    expect(result?.announced).toEqual([...old, 'a'])
    expect(result?.saved).toEqual([...old.slice(1), 'a'])
  })

  it('marks every fresh problem and announces only the first', () => {
    const result = sleepAnnouncement(input({ problems: [problem('a'), problem('b'), problem('c')], announced: new Set(['a']) }))
    expect(result).toEqual({ announced: ['a', 'b', 'c'], saved: ['a', 'b', 'c'], message: 'message b' })
  })
})
