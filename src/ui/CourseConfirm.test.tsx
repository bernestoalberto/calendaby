import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CourseConfirm } from './CourseConfirm'

const nothing = () => undefined

describe('CourseConfirm', () => {
  it('spells out what will start before anything is saved', () => {
    const html = renderToStaticMarkup(
      <CourseConfirm baby="Ada" ring="always" courses={[{ name: 'Amoxicillin', days: 10, perDay: 1, doseMl: 5, note: 'with food' }]} onStart={nothing} onClose={nothing} />,
    )
    expect(html.replace(/<!-- -->/g, '')).toContain('For Ada: 10 days, 1 time a day, 5 ml each, with food')
    expect(html).toContain('Start and log dose 1')
    expect(html).toContain('Not now')
  })

  it('promises only the reminders this phone or browser can give', () => {
    const sheet = (ring: 'always' | 'open' | 'off') => renderToStaticMarkup(<CourseConfirm baby="Ada" ring={ring} courses={[]} onStart={nothing} onClose={nothing} />)
    expect(sheet('always')).toContain('a reminder for each dose until the last day.')
    expect(sheet('open')).toContain('only while Calendaby is open')
    expect(sheet('off')).toContain('Reminders are off on this phone')
    expect(sheet('off')).not.toContain('a reminder for each dose')
  })
})
