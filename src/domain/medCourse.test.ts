import { describe, expect, it } from 'vitest'
import { activeCourseViews, addCourses, buildCourse, courseAlerts, courseDay, isCourseAlertId, nextDose, parseCourses, recentCourseAlertIds } from './medCourse'
import type { MedCourse } from './medCourse.model'

const at = (d: number, hh: number, mm = 0) => new Date(2026, 11, d, hh, mm).getTime()
const course = (over: Partial<MedCourse> = {}): MedCourse => ({
  id: 'c1', childId: 'k', name: 'Amoxicillin', startedAt: at(10, 9, 30), days: 10, times: ['08:00', '14:00', '20:00'], note: 'with food', ...over,
})

describe('buildCourse', () => {
  it('spreads the times of the day and clamps days and doses a day', () => {
    expect(buildCourse({ name: ' Amox ', days: 10, perDay: 3, note: ' with food ' }, 'k', at(10, 9), 'c1')).toMatchObject({
      name: 'Amox', times: ['08:00', '14:00', '20:00'], note: 'with food', days: 10,
    })
    expect(buildCourse({ name: 'A', days: 500, perDay: 9, note: '' }, 'k', at(10, 9), 'c1')).toMatchObject({ days: 60, times: ['08:00', '12:00', '16:00', '20:00'] })
  })
  it('refuses an empty name', () => {
    expect(buildCourse({ name: ' ', days: 3, perDay: 2, note: '' }, 'k', 0, 'c1')).toBeUndefined()
  })
})

describe('courseDay', () => {
  it('counts the day from the start day', () => {
    expect(courseDay(course(), at(10, 23))).toBe(1)
    expect(courseDay(course(), at(12, 7))).toBe(3)
    expect(courseDay(course(), at(20, 12))).toBe(11)
  })
})

describe('nextDose', () => {
  it('skips doses before the start and finds the next one today', () => {
    expect(nextDose(course(), at(10, 9, 31))).toBe(at(10, 14))
    expect(nextDose(course(), at(10, 21))).toBe(at(11, 8))
  })
  it('is undefined after the last dose', () => {
    expect(nextDose(course(), at(19, 21))).toBeUndefined()
  })
})

describe('activeCourseViews', () => {
  it('shows a running course for its child with the day and next dose', () => {
    const [v] = activeCourseViews([course()], 'k', at(12, 9))
    expect(v).toMatchObject({ id: 'c1', name: 'Amoxicillin', dayText: 'Day 3 of 10', nextAt: at(12, 14), note: 'with food' })
  })
  it('hides it for another child and after the course ends', () => {
    expect(activeCourseViews([course()], 'other', at(12, 9))).toEqual([])
    expect(activeCourseViews([course()], 'k', at(21, 9))).toEqual([])
  })
})

describe('courseAlerts', () => {
  const NAMES = { k: 'Ada', k2: 'Leo' }

  it('schedules every remaining dose, so it rings to the last day with the app closed, and never after', () => {
    const alerts = courseAlerts([course()], NAMES, at(12, 9))
    expect(alerts.slice(0, 3).map((a) => a.at)).toEqual([at(12, 14), at(12, 20), at(13, 8)])
    expect(alerts).toHaveLength(2 + 7 * 3)
    expect(alerts.at(-1)?.at).toBe(at(19, 20))
    expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length)
    expect(alerts.every((a) => isCourseAlertId(a.id) && !a.repeat && a.kind === 'reminder')).toBe(true)
    expect(alerts[0]).toMatchObject({ title: 'Ada: Amoxicillin', body: 'Day 3 of 10: time for Amoxicillin (with food).' })
  })
  it('names the baby of each course and skips a course whose baby is gone', () => {
    const titles = courseAlerts([course(), course({ id: 'c2', childId: 'k2', name: 'Iron' }), course({ id: 'c3', childId: 'gone' })], NAMES, at(12, 9)).map((a) => a.title)
    expect(new Set(titles)).toEqual(new Set(['Ada: Amoxicillin', 'Leo: Iron']))
  })
  it('keeps the soonest doses when there are more than the phone should hold', () => {
    const long = (id: string) => course({ id, days: 60, times: ['08:00', '12:00', '16:00', '20:00'] })
    const alerts = courseAlerts([long('a'), long('b'), long('c')], NAMES, at(10, 9, 30))
    expect(alerts).toHaveLength(120)
    expect(new Set(alerts.map((a) => a.id)).size).toBe(120)
    expect(alerts.at(-1)?.at).toBe(at(20, 8))
  })
  it('schedules nothing once the course is over', () => {
    expect(courseAlerts([course()], NAMES, at(21, 9))).toEqual([])
  })
  it('keeps a dose that was due minutes ago, so opening the app does not cancel a late ring', () => {
    expect(recentCourseAlertIds([course()], at(12, 14, 5))).toEqual([courseAlerts([course()], NAMES, at(12, 13))[0].id])
    expect(recentCourseAlertIds([course()], at(12, 18))).toEqual([])
  })
})

describe('alert ids', () => {
  it('stay with their course when a course before it goes', () => {
    const second = course({ id: 'c2', name: 'Iron' })
    const together = courseAlerts([course(), second], { k: 'Ada' }, at(12, 9))
    const alone = courseAlerts([second], { k: 'Ada' }, at(12, 9))
    expect(together.filter((a) => a.title.includes('Iron')).map((a) => a.id)).toEqual(alone.map((a) => a.id))
  })
})

describe('a dose alert Android has not delivered yet', () => {
  it('is kept for the hour its alarm may be late', () => {
    expect(recentCourseAlertIds([course()], at(12, 14, 59))).toHaveLength(1)
    expect(recentCourseAlertIds([course()], at(12, 15, 1))).toEqual([])
  })
})

describe('addCourses', () => {
  const input = { name: 'Iron', days: 5, perDay: 1, note: '' }
  const ids = () => 'new'

  it('forgets finished courses, so they never use up the limit', () => {
    const over = ['a', 'b', 'c'].map((id) => course({ id }))
    const res = addCourses(over, [input], 'k', at(25, 9), ids)
    expect(res.added.map((c) => c.name)).toEqual(['Iron'])
    expect(res.courses).toEqual(res.added)
  })
  it('refuses more than the limit and a medicine already running for this baby', () => {
    const full = ['a', 'b', 'c'].map((id) => course({ id, name: id }))
    expect(addCourses(full, [input], 'k', at(12, 9), ids)).toMatchObject({ added: [], problem: expect.stringContaining('3 courses') })
    expect(addCourses([course()], [{ ...input, name: 'amoxicillin ' }], 'k', at(12, 9), ids)).toMatchObject({ added: [], problem: expect.stringContaining('already running') })
    expect(addCourses([course()], [{ ...input, name: 'amoxicillin' }], 'k2', at(12, 9), ids).added).toHaveLength(1)
  })
})

describe('parseCourses', () => {
  it('reads stored courses and falls back to none', () => {
    expect(parseCourses(JSON.stringify([course()]))).toEqual([course()])
    expect(parseCourses('nope')).toEqual([])
    expect(parseCourses(undefined)).toEqual([])
  })
})
