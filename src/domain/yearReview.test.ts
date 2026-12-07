import { describe, expect, it } from 'vitest'
import type { BabyEvent } from './events'
import { parseSchedule } from './schedule'
import { availableReviewYears, buildYearReview, formatYearReviewText, isYearEndReviewSeason } from './yearReview'

const SCHEDULE = parseSchedule({ dayStart: '07:00', nightStart: '19:00' })

describe('yearReview', () => {
  it('lists available years newest first and falls back to current year', () => {
    const now = new Date(2026, 11, 7).getTime()
    expect(availableReviewYears([], now)).toEqual([2026])
    const events: BabyEvent[] = [
      { id: '1', kind: 'diaper', at: new Date(2025, 4, 1).getTime(), loggedBy: 'Mom', contents: 'wet' },
      { id: '2', kind: 'diaper', at: new Date(2026, 1, 2).getTime(), loggedBy: 'Dad', contents: 'dirty' },
    ]
    expect(availableReviewYears(events, now)).toEqual([2026, 2025])
  })

  it('aggregates sleep, feeds, diapers, activities, growth, and streak for a year', () => {
    const day1 = new Date(2026, 5, 10, 9, 0).getTime()
    const day2 = new Date(2026, 5, 11, 10, 0).getTime()
    const events: BabyEvent[] = [
      { id: 's1', kind: 'sleep', at: day1, loggedBy: 'Mom', phase: 'start' },
      { id: 's2', kind: 'sleep', at: day1 + 90 * 60_000, loggedBy: 'Mom', phase: 'end' },
      { id: 'f1', kind: 'feed', at: day1 + 120 * 60_000, loggedBy: 'Dad', method: 'bottle', amountMl: 120 },
      { id: 'd1', kind: 'diaper', at: day2, loggedBy: 'Mom', contents: 'both' },
      { id: 'a1', kind: 'activity', at: day2 + 30 * 60_000, loggedBy: 'Mom', type: 'tummy', durationMin: 15 },
      { id: 'm1', kind: 'measure', at: day1, loggedBy: 'Mom', weightG: 6000 },
      { id: 'm2', kind: 'measure', at: day2, loggedBy: 'Mom', weightG: 6400 },
      { id: 'ms1', kind: 'milestone', at: day2, loggedBy: 'Mom', milestoneId: 'm-1', state: 'yes', text: 'Smiles' },
      { id: 'v1', kind: 'vaccine', at: day2, loggedBy: 'Mom', vaccineId: 'rotavirus', label: 'Rotavirus' },
    ]
    const review = buildYearReview({ events, year: 2026, unit: 'ml', schedule: SCHEDULE, activityTypes: [{ id: 'tummy', label: 'Tummy time' }] })
    expect(review.totalEvents).toBe(9)
    expect(review.activeDays).toBe(2)
    expect(review.longestStreakDays).toBe(2)
    expect(review.sleep.totalMinutes).toBe(90)
    expect(review.sleep.naps).toBe(1)
    expect(review.feeding.bottleMl).toBe(120)
    expect(review.diapers.both).toBe(1)
    expect(review.activities.topActivity).toEqual({ label: 'Tummy time', minutes: 15 })
    expect(review.activities.milestonesYes).toBe(1)
    expect(review.activities.vaccines).toBe(1)
    expect(review.growth.weightDeltaText).toBe('+0.4 kg')

    const text = formatYearReviewText(review, 'Mia', 'ml')
    expect(text).toContain("Mia's 2026 Year in Review")
    expect(text).toContain('120 ml')
  })

  it('only enables year-end review in December', () => {
    expect(isYearEndReviewSeason(new Date(2026, 11, 7).getTime())).toBe(true)
    expect(isYearEndReviewSeason(new Date(2026, 10, 30).getTime())).toBe(false)
    expect(isYearEndReviewSeason(new Date(2026, 0, 15).getTime())).toBe(false)
  })
})
