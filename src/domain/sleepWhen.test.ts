import { describe, expect, it } from 'vitest'
import { minutesAgo, sleepTimeProblem } from './sleepWhen'

const NOW = Date.parse('2026-12-01T15:00:00')
const MIN = 60_000

describe('sleepWhen', () => {
  it('turns "N minutes ago" into a time', () => {
    expect(minutesAgo(NOW, 15)).toBe(NOW - 15 * MIN)
    expect(minutesAgo(NOW, 0)).toBe(NOW)
  })

  it('accepts a fell-asleep time in the past', () => {
    expect(sleepTimeProblem('start', NOW - 15 * MIN, NOW)).toBeUndefined()
  })

  it('refuses a missing, invalid or future time', () => {
    expect(sleepTimeProblem('start', undefined, NOW)).toBe('Enter a valid time')
    expect(sleepTimeProblem('start', Number.NaN, NOW)).toBe('Enter a valid time')
    expect(sleepTimeProblem('start', NOW + 10 * MIN, NOW)).toBe('That time is in the future')
  })

  it('allows a few seconds of clock drift on "now"', () => {
    expect(sleepTimeProblem('start', NOW + 30_000, NOW)).toBeUndefined()
  })

  it('needs a wake-up after the sleep it ends', () => {
    const started = NOW - 60 * MIN
    expect(sleepTimeProblem('end', NOW - 5 * MIN, NOW, started)).toBeUndefined()
    expect(sleepTimeProblem('end', started - MIN, NOW, started)).toBe('The wake-up has to be after falling asleep')
    expect(sleepTimeProblem('end', started, NOW, started)).toBe('The wake-up has to be after falling asleep')
  })
})
