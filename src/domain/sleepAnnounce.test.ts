import { describe, expect, it } from 'vitest'
import { SLEEP_NOTIFIED_KEEP, deliverSleepAnnouncement, sleepAnnouncement } from './sleepAnnounce.js'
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

  it('notifies only after the announced keys are saved, so a reload cannot announce again', async () => {
    const steps: string[] = []
    let finishSave = () => {}
    const save = (keys: string[]) =>
      new Promise<void>((resolve) => {
        steps.push(`save ${keys.join()}`)
        finishSave = resolve
      })
    const notify = (message: string) => {
      steps.push(`notify ${message}`)
      return Promise.resolve()
    }
    const done = deliverSleepAnnouncement({ announced: ['a'], saved: ['a'], message: 'message a' }, { save, notify })
    await Promise.resolve()
    expect(steps).toEqual(['save a'])
    finishSave()
    await done
    expect(steps).toEqual(['save a', 'notify message a'])
  })

  it('still notifies when the save fails, and skips the notification without a message', async () => {
    const notified: string[] = []
    const notify = (message: string) => Promise.resolve(void notified.push(message))
    await deliverSleepAnnouncement({ announced: ['a'], saved: ['a'], message: 'm' }, { save: () => Promise.reject(new Error('disk')), notify })
    await deliverSleepAnnouncement({ announced: ['b'], saved: ['b'], message: undefined }, { save: () => Promise.resolve(), notify })
    expect(notified).toEqual(['m'])
  })

  it('marks every fresh problem and announces only the first', () => {
    const result = sleepAnnouncement(input({ problems: [problem('a'), problem('b'), problem('c')], announced: new Set(['a']) }))
    expect(result).toEqual({ announced: ['a', 'b', 'c'], saved: ['a', 'b', 'c'], message: 'message b' })
  })
})
