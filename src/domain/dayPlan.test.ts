import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { DEFAULT_SCHEDULE } from './schedule'
import { buildDayPlan, formatDayPlan } from './dayPlan'

const DAY = new Date(2026, 11, 5, 0, 0).getTime()
const H = 3_600_000
const M = 60_000
const at = (h: number, m = 0) => DAY + h * H + m * M

describe('dayPlan', () => {
  it('projects naps, feeds, and bedtime for the rest of the day and formats a shareable list', () => {
    const now = at(11, 0)
    const events: BabyEvent[] = [
      // 3 wake windows of 120m and naps of 60m
      { id: 's1', kind: 'sleep', phase: 'start', at: at(6, 0) - 24 * H, loggedBy: 'Dad' },
      { id: 's2', kind: 'sleep', phase: 'end', at: at(7, 0) - 24 * H, loggedBy: 'Dad' },
      { id: 's3', kind: 'sleep', phase: 'start', at: at(9, 0) - 24 * H, loggedBy: 'Dad' },
      { id: 's4', kind: 'sleep', phase: 'end', at: at(10, 0) - 24 * H, loggedBy: 'Dad' },
      { id: 's5', kind: 'sleep', phase: 'start', at: at(12, 0) - 24 * H, loggedBy: 'Dad' },
      { id: 's6', kind: 'sleep', phase: 'end', at: at(13, 0) - 24 * H, loggedBy: 'Dad' },
      { id: 's7', kind: 'sleep', phase: 'start', at: at(9, 0), loggedBy: 'Dad' },
      { id: 's8', kind: 'sleep', phase: 'end', at: at(10, 0), loggedBy: 'Dad' },
      // Feeds every 3h, bottle
      { id: 'f1', kind: 'feed', method: 'bottle', amountMl: 120, at: at(4, 15), loggedBy: 'Dad' },
      { id: 'f2', kind: 'feed', method: 'bottle', amountMl: 120, at: at(7, 15), loggedBy: 'Dad' },
      { id: 'f3', kind: 'feed', method: 'bottle', amountMl: 120, at: at(10, 15), loggedBy: 'Dad' },
    ]
    const plan = buildDayPlan(events, undefined, undefined, now, DEFAULT_SCHEDULE)
    expect(plan.some((i) => i.kind === 'nap')).toBe(true)
    expect(plan.some((i) => i.kind === 'feed')).toBe(true)
    expect(plan.at(-1)?.kind).toBe('bedtime')

    const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
    const text = formatDayPlan(plan, clock)
    expect(text).toMatch(/^Today’s Plan\n\n/)
    expect(text).toContain('Nap')
    expect(text).toContain('bottle')
    expect(text).toContain('bedtime')
  })

  it('returns a helpful fallback line when there is not enough history yet', () => {
    const text = formatDayPlan([], (ms) => String(ms))
    expect(text).toContain('Today’s Plan')
    expect(text).toContain('Log a few')
  })
})
