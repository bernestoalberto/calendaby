import { describe, expect, it } from 'vitest'
import { dayFraction, metricClass, progressTone, recencyTone, sleepTone } from './metricTone'
import { parseSchedule } from './schedule'

const SCHEDULE = parseSchedule({ dayStart: '07:00', nightStart: '19:00' })

describe('metricTone', () => {
  it('paces cumulative progress by time of day', () => {
    expect(progressTone(0, 6, 0.15)).toBe('warn')
    expect(progressTone(0, 6, 0.5)).toBe('low')
    expect(progressTone(3, 6, 0.5)).toBe('good')
    expect(progressTone(2, 6, 0.6)).toBe('warn')
    expect(progressTone(14 * 60, 14 * 60, 1)).toBe('good')
  })

  it('computes dayFraction within dayStart..nightStart', () => {
    const noon = new Date(2026, 11, 6, 13, 0).getTime()
    expect(dayFraction(noon, SCHEDULE)).toBeCloseTo(0.5, 2)
    const early = new Date(2026, 11, 6, 5, 0).getTime()
    expect(dayFraction(early, SCHEDULE)).toBe(0.15)
  })

  it('scores recency into good / warn / low', () => {
    expect(recencyTone(undefined, 100, 200)).toBe('low')
    expect(recencyTone(80, 100, 200)).toBe('good')
    expect(recencyTone(150, 100, 200)).toBe('warn')
    expect(recencyTone(250, 100, 200)).toBe('low')
  })

  it('scores sleep wake-window status', () => {
    const now = 1_000_000
    expect(sleepTone(true, undefined, now)).toBe('good')
    expect(sleepTone(false, { nextNapAt: now + 600_000, kind: 'nap', basis: 'own', wakeWindowMin: 120 }, now)).toBe('good')
    expect(sleepTone(false, { nextNapAt: now - 15 * 60_000, kind: 'nap', basis: 'own', wakeWindowMin: 120 }, now)).toBe('warn')
    expect(sleepTone(false, { nextNapAt: now - 45 * 60_000, kind: 'nap', basis: 'own', wakeWindowMin: 120 }, now)).toBe('low')
  })

  it('formats css class name', () => {
    expect(metricClass('good')).toBe('metric-good')
    expect(metricClass('warn')).toBe('metric-warn')
    expect(metricClass('low')).toBe('metric-low')
    expect(metricClass(undefined)).toBeUndefined()
  })
})
