import { describe, expect, it } from 'vitest'
import { APPT_HASH_BASE, appointmentAlertId } from '../domain/appointmentAlerts'
import { parseSchedule } from '../domain/schedule'
import { diffAlertSchedule, filterScheduledAlerts } from './alertPolicy'

const schedule = parseSchedule({ dayStart: '07:00', nightStart: '19:00' })
const local = (hour: number, minute = 0) => new Date(2026, 11, 3, hour, minute).getTime()

describe('alertPolicy', () => {
  it('silences routine and day-before alerts during night hours, but keeps 2h-before and leave-now alerts', () => {
    const now = local(10, 0)
    const alerts = [
      { id: 101, at: local(14, 0), title: 'Maya: nap soon', body: 'daytime' },
      { id: 102, at: local(22, 0), title: 'Maya: feed soon', body: 'nighttime routine' },
      { id: 200_000, at: local(21, 0), title: 'Tomorrow: Checkup', body: 'nighttime day-before' },
      { id: 200_001, at: local(21, 30), title: 'In 2 hours: Checkup', body: 'nighttime 2h' },
      { id: 200_002, at: local(23, 0), title: 'Time to leave: Checkup', body: 'nighttime leave' },
      { id: 103, at: local(9, 0), title: 'Past alert', body: 'already passed' },
    ]
    const kept = filterScheduledAlerts(alerts, now, schedule)
    expect(kept.map((a) => a.id)).toEqual([101, 200_001, 200_002])
  })

  it('diffs alert schedules and marks identical schedules unchanged', () => {
    const a1 = { id: 101, at: local(14), title: 'Nap', body: 'Soon' }
    const a2 = { id: 102, at: local(15), title: 'Feed', body: 'Soon' }
    expect(diffAlertSchedule([a1, a2], [a1, a2])).toEqual({ unchanged: true, toCancel: [], toSchedule: [] })

    const a2Updated = { ...a2, at: local(15, 30) }
    const a3 = { id: 103, at: local(16), title: 'Diaper', body: 'Check' }
    expect(diffAlertSchedule([a1, a2], [a2Updated, a3])).toEqual({
      unchanged: false,
      toCancel: [101, 102],
      toSchedule: [a2Updated, a3],
    })
  })

  it('hashes appointment ids deterministically into the safe range', () => {
    const id0 = appointmentAlertId('gmail:abc123', 0)
    const id1 = appointmentAlertId('gmail:abc123', 1)
    const id2 = appointmentAlertId('gmail:abc123', 2)
    expect(id0).toBeGreaterThanOrEqual(APPT_HASH_BASE)
    expect(id1).toBe(id0 + 1)
    expect(id2).toBe(id0 + 2)
    expect(appointmentAlertId('gmail:abc123', 0)).toBe(id0)
  })
})
