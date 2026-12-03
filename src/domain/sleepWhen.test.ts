import { describe, expect, it } from 'vitest'
import { minutesAgo, parseSleepLimit, sleepLengthWarning, sleepTimeProblem } from './sleepWhen'

const NOW = Date.parse('2026-12-01T15:00:00')
const MIN = 60_000

describe('parseSleepLimit', () => {
  it('accepts whole hours from 1 to 24 and nothing else', () => {
    expect(['1', '10', '24'].map(parseSleepLimit)).toEqual([1, 10, 24])
    expect(['', ' ', '0', '25', '10.5', '-3', 'abc'].map(parseSleepLimit).filter((n) => n !== undefined)).toEqual([])
  })
})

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

describe('sleepLengthWarning', () => {
  const end = (mins: number, secs = 0) => NOW + mins * MIN + secs * 1000

  it('is quiet up to the limit, counting whole minutes', () => {
    expect(sleepLengthWarning(NOW, end(13 * 60), 13)).toBeUndefined()
    expect(sleepLengthWarning(NOW, end(13 * 60, 59), 13)).toBeUndefined()
  })

  it('warns one minute past the limit', () => {
    expect(sleepLengthWarning(NOW, end(13 * 60 + 1), 13)).toBe('That is 13h 1m of sleep, longer than 13 hours. Check the times.')
  })

  it('honours another limit', () => {
    expect(sleepLengthWarning(NOW, end(11 * 60 + 1), 11)).toContain('longer than 11 hours')
    expect(sleepLengthWarning(NOW, end(13 * 60 + 1), 15)).toBeUndefined()
  })

  it('says nothing without both times', () => {
    expect(sleepLengthWarning(undefined, NOW, 13)).toBeUndefined()
    expect(sleepLengthWarning(NOW, undefined, 13)).toBeUndefined()
  })
})