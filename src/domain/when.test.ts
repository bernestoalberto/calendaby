import { describe, expect, it } from 'vitest'
import { resolveWhen } from './when'

// Local times, as the parent's clock shows them.
const local = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()
const now = local(20, 18, 40)

describe('resolveWhen', () => {
  it('counts "ago" back from now', () => {
    expect(resolveWhen({ ago: 15 }, now)).toBe(local(20, 18, 25))
    expect(resolveWhen({ ago: 0 }, now)).toBe(now)
  })

  it('reads a clock time as today when it has passed', () => {
    expect(resolveWhen({ clock: '07:05' }, now)).toBe(local(20, 7, 5))
    expect(resolveWhen({ clock: '18:40' }, now)).toBe(now)
  })

  it('reads a clock time still to come as yesterday', () => {
    expect(resolveWhen({ clock: '23:40' }, local(20, 0, 10))).toBe(local(19, 23, 40))
  })

  it('allows a minute of slack before calling it yesterday', () => {
    expect(resolveWhen({ clock: '18:41' }, now)).toBe(local(20, 18, 41))
    expect(resolveWhen({ clock: '18:42' }, now)).toBe(local(19, 18, 42))
  })

  it('reads no choice as now', () => {
    expect(resolveWhen(null, now)).toBe(now)
  })

  it('keeps the day of the entry being edited', () => {
    expect(resolveWhen({ clock: '21:15' }, now, { day: local(12, 20, 0) })).toBe(local(12, 21, 15))
  })

  it('takes the latest such time before a limit, so an overnight sleep needs no date', () => {
    const woke = local(20, 6, 0)
    expect(resolveWhen({ clock: '20:30' }, now, { day: woke, notAfter: woke })).toBe(local(19, 20, 30))
    expect(resolveWhen({ clock: '04:30' }, now, { day: woke, notAfter: woke })).toBe(local(20, 4, 30))
  })

  it('keeps an exact moment as it is', () => {
    expect(resolveWhen({ at: local(1, 9, 0) + 1234 }, now)).toBe(local(1, 9, 0) + 1234)
  })

  it('has no answer for an empty or impossible clock time', () => {
    for (const clock of ['', '7', '24:00', '12:60', 'ab:cd']) expect(resolveWhen({ clock }, now)).toBeUndefined()
  })
})
