import { describe, expect, it } from 'vitest'
import { activeCourseViews, buildCourse, courseAlerts, courseDay, COURSE_ID_BASE, nextDose, parseCourses } from './medCourse'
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
  it('schedules the next two days of doses as one-offs with their own ids', () => {
    const alerts = courseAlerts('Ada', [course()], at(12, 9))
    expect(alerts.map((a) => a.at)).toEqual([at(12, 14), at(12, 20), at(13, 8), at(13, 14), at(13, 20)])
    expect(new Set(alerts.map((a) => a.id)).size).toBe(alerts.length)
    expect(alerts.every((a) => a.id >= COURSE_ID_BASE && !a.repeat && a.kind === 'reminder')).toBe(true)
    expect(alerts[0].body).toContain('Amoxicillin')
  })
  it('schedules nothing once the course is over', () => {
    expect(courseAlerts('Ada', [course()], at(21, 9))).toEqual([])
  })
})

describe('parseCourses', () => {
  it('reads stored courses and falls back to none', () => {
    expect(parseCourses(JSON.stringify([course()]))).toEqual([course()])
    expect(parseCourses('nope')).toEqual([])
    expect(parseCourses(undefined)).toEqual([])
  })
})
