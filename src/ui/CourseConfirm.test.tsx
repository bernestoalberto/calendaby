import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CourseConfirm } from './CourseConfirm'

const nothing = () => undefined

describe('CourseConfirm', () => {
  it('spells out what will start before anything is saved', () => {
    const html = renderToStaticMarkup(
      <CourseConfirm baby="Ada" courses={[{ name: 'Amoxicillin', days: 10, perDay: 1, doseMl: 5, note: 'with food' }]} onStart={nothing} onClose={nothing} />,
    )
    expect(html.replace(/<!-- -->/g, '')).toContain('For Ada: 10 days, 1 time a day, 5 ml each, with food')
    expect(html).toContain('Start and log dose 1')
    expect(html).toContain('Not now')
  })
})
