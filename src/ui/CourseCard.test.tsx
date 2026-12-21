import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CourseCard } from './CourseCard'

const AT = new Date(2026, 11, 12, 14, 0).getTime()
const course = { id: 'c1', name: 'Amoxicillin', dayText: 'Day 3 of 10', nextAt: AT, note: 'with food' }

describe('CourseCard', () => {
  it('shows the day, the next dose, the note and the two buttons', () => {
    const html = renderToStaticMarkup(<CourseCard courses={[course]} onCourseDose={() => {}} onCourseStop={() => {}} />)
    expect(html).toContain('Amoxicillin')
    expect(html).toContain('Day 3 of 10')
    expect(html).toContain('with food')
    expect(html).toContain('Dose given')
    expect(html).toContain('Stop course')
  })
  it('says the last dose is given when no dose is left', () => {
    expect(renderToStaticMarkup(<CourseCard courses={[{ ...course, nextAt: undefined, note: '' }]} />)).toContain('last dose given')
  })
})
