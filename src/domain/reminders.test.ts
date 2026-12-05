import { afterAll, describe, expect, it } from 'vitest'
import type { Reminder } from './reminders.model'
import {
  REMINDER_ID_BASE,
  REMINDER_ID_MAX,
  firstFreeSlot,
  REMINDER_GRACE_MS,
  nextOccurrence,
  recentReminderIds,
  reminderAlerts,
  reminderIds,
  reminderSchema,
  validateForSave,
} from './reminders'

const ZONE = 'America/New_York'
const SUNDAY = 1
const MONDAY = 2
const SATURDAY = 7

// Pinned here, not in beforeAll: fixtures in describe bodies are built before any hook runs.
const savedZone = process.env.TZ
process.env.TZ = ZONE
afterAll(() => {
  if (savedZone === undefined) delete process.env.TZ
  else process.env.TZ = savedZone
})

const EDT_OFFSET_MINUTES = 240
const EST_OFFSET_MINUTES = 300

describe('time zone pinning', () => {
  it('really runs these tests in New York time, so the DST cases cross a real change', () => {
    expect(new Date(2026, 0, 15, 12).getTimezoneOffset()).toBe(EST_OFFSET_MINUTES)
    expect(new Date(2026, 2, 8, 12).getTimezoneOffset()).toBe(EDT_OFFSET_MINUTES)
  })
})

const local = (y: number, mo: number, d: number, h = 0, mi = 0): number => new Date(y, mo - 1, d, h, mi).getTime()
const daily = (time: string, slot = 0): Reminder => ({ slot, text: 'Vitamin D', time, repeat: { kind: 'daily' }, enabled: true })

describe('nextOccurrence', () => {
  it('rolls a daily reminder over the month and the year', () => {
    expect(nextOccurrence(daily('08:00'), local(2026, 12, 31, 9))).toBe(local(2027, 1, 1, 8))
    expect(nextOccurrence(daily('08:00'), local(2026, 11, 30, 9))).toBe(local(2026, 12, 1, 8))
  })

  it('keeps the wall clock across spring forward and fall back', () => {
    const spring = nextOccurrence(daily('08:00'), local(2026, 3, 7, 9))
    expect(new Date(spring ?? 0).getHours()).toBe(8)
    expect(new Date(spring ?? 0).getDate()).toBe(8)
    const fall = nextOccurrence(daily('08:00'), local(2026, 10, 31, 9))
    expect(new Date(fall ?? 0).getHours()).toBe(8)
    expect(new Date(fall ?? 0).getDate()).toBe(1)
  })

  it('moves a skipped 02:30 to a real instant after now', () => {
    const now = local(2026, 3, 7, 12)
    const at = nextOccurrence(daily('02:30'), now)
    expect(at).toBeGreaterThan(now)
    expect(new Date(at ?? 0).getDate()).toBe(8)
  })

  it('numbers weekdays 1=Sunday..7=Saturday', () => {
    const r: Reminder = { ...daily('08:00'), repeat: { kind: 'weekdays', days: [MONDAY] } }
    // 2026-12-04 is a Friday
    expect(new Date(nextOccurrence(r, local(2026, 12, 4, 9)) ?? 0).getDay()).toBe(1)
    const sun: Reminder = { ...r, repeat: { kind: 'weekdays', days: [SUNDAY] } }
    expect(nextOccurrence(sun, local(2026, 12, 4, 9))).toBe(local(2026, 12, 6, 8))
  })

  it('is undefined for a fired one-off or a disabled reminder', () => {
    const once: Reminder = { ...daily('08:00'), repeat: { kind: 'once', date: '2026-12-04' } }
    expect(nextOccurrence(once, local(2026, 12, 4, 9))).toBeUndefined()
    expect(nextOccurrence(once, local(2026, 12, 4, 7))).toBe(local(2026, 12, 4, 8))
    expect(nextOccurrence({ ...daily('08:00'), enabled: false }, local(2026, 12, 4, 7))).toBeUndefined()
  })
})

describe('schema and save validation', () => {
  const past = { slot: 0, text: '  Pump  ', time: '08:00', repeat: { kind: 'once', date: '2020-01-01' }, enabled: true }

  it('loads a past one-off but rejects it on save', () => {
    const parsed = reminderSchema.parse(past)
    expect(parsed.text).toBe('Pump')
    expect(validateForSave(parsed, local(2026, 12, 4, 9)).ok).toBe(false)
    expect(validateForSave(daily('08:00'), local(2026, 12, 4, 9)).ok).toBe(true)
  })

  it('rejects bad shapes', () => {
    expect(reminderSchema.safeParse({ ...past, slot: 20 }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, text: '   ' }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, time: '24:00' }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, repeat: { kind: 'weekdays', days: [] } }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, repeat: { kind: 'weekdays', days: [2, 2] } }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, repeat: { kind: 'weekdays', days: [8] } }).success).toBe(false)
  })

  it('rejects calendar dates that do not exist instead of rolling them over', () => {
    expect(reminderSchema.safeParse({ ...past, repeat: { kind: 'once', date: '2027-02-31' } }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, repeat: { kind: 'once', date: '2027-02-29' } }).success).toBe(false)
    expect(reminderSchema.safeParse({ ...past, repeat: { kind: 'once', date: '2028-02-29' } }).success).toBe(true)
  })
})

describe('ids and slots', () => {
  it('never collides across all slots and weekdays', () => {
    const all = Array.from({ length: 20 }, (_, slot) =>
      reminderIds({ ...daily('08:00', slot), repeat: { kind: 'weekdays', days: [1, 2, 3, 4, 5, 6, SATURDAY] } }),
    ).flat()
    const dailies = Array.from({ length: 20 }, (_, slot) => reminderIds(daily('08:00', slot))).flat()
    const ids = [...all, ...dailies]
    expect(new Set(ids).size).toBe(ids.length)
    expect(Math.min(...ids)).toBe(REMINDER_ID_BASE)
    expect(Math.max(...ids)).toBeLessThanOrEqual(REMINDER_ID_MAX)
  })

  it('frees a slot after removal and is undefined when full', () => {
    const full = Array.from({ length: 20 }, (_, slot) => daily('08:00', slot))
    expect(firstFreeSlot(full)).toBeUndefined()
    expect(firstFreeSlot(full.filter((r) => r.slot !== 7))).toBe(7)
    expect(firstFreeSlot([])).toBe(0)
  })
})

describe('reminderAlerts', () => {
  it('makes one alert per weekday with its own id and kind reminder', () => {
    const r: Reminder = { ...daily('08:00', 2), repeat: { kind: 'weekdays', days: [MONDAY, SATURDAY] } }
    const alerts = reminderAlerts('Mia', [r], local(2026, 12, 4, 9))
    expect(alerts.map((a) => a.id)).toEqual([REMINDER_ID_BASE + 2 * 8 + MONDAY, REMINDER_ID_BASE + 2 * 8 + SATURDAY])
    expect(alerts.every((a) => a.kind === 'reminder')).toBe(true)
    expect(alerts[0].title).toContain('Mia')
    expect(alerts[0].body).toContain('Vitamin D')
    expect(alerts[1].at).toBe(local(2026, 12, 5, 8))
  })

  it('skips disabled and fired reminders', () => {
    const fired: Reminder = { ...daily('08:00', 1), repeat: { kind: 'once', date: '2026-12-01' } }
    expect(reminderAlerts('Mia', [fired, { ...daily('08:00'), enabled: false }], local(2026, 12, 4, 9))).toEqual([])
  })

  it('gives daily and weekday reminders a repeat spec, and one-offs none', () => {
    const weekly: Reminder = { ...daily('07:05', 2), repeat: { kind: 'weekdays', days: [MONDAY, SATURDAY] } }
    const once: Reminder = { ...daily('08:00', 3), repeat: { kind: 'once', date: '2026-12-10' } }
    const alerts = reminderAlerts('Mia', [daily('08:30', 1), weekly, once], local(2026, 12, 4, 9))
    expect(alerts.map((a) => a.repeat)).toEqual([
      { hour: 8, minute: 30 },
      { weekday: MONDAY, hour: 7, minute: 5 },
      { weekday: SATURDAY, hour: 7, minute: 5 },
      undefined,
    ])
  })
})

describe('recentReminderIds', () => {
  const MINUTE_MS = 60_000
  const base = { slot: 0, text: 'Vitamin D', enabled: true } as const
  // Wednesday 2026-12-02 10:00 local.
  const WED_10 = new Date(2026, 11, 2, 10, 0).getTime()
  const WEDNESDAY = 4
  const daily = (time: string, enabled = true): Reminder => ({ ...base, time, enabled, repeat: { kind: 'daily' } })

  it('keeps a daily reminder that rang inside the window, including the exact end', () => {
    expect(recentReminderIds([daily('09:30')], WED_10)).toEqual([REMINDER_ID_BASE])
    expect(recentReminderIds([daily('10:00')], WED_10)).toEqual([REMINDER_ID_BASE])
  })

  it('drops one exactly at the window start, one before it, and one still ahead', () => {
    expect(recentReminderIds([daily('09:00')], WED_10)).toEqual([])
    expect(recentReminderIds([daily('08:59')], WED_10)).toEqual([])
    expect(recentReminderIds([daily('10:01')], WED_10)).toEqual([])
    expect(REMINDER_GRACE_MS).toBe(60 * MINUTE_MS)
  })

  it('keeps a reminder that rang before midnight, seen just after it', () => {
    const justAfterMidnight = new Date(2026, 11, 3, 0, 10).getTime()
    expect(recentReminderIds([daily('23:45')], justAfterMidnight)).toEqual([REMINDER_ID_BASE])
  })

  it('keeps a recent one-off and drops an old one', () => {
    const once = (time: string): Reminder => ({ ...base, time, repeat: { kind: 'once', date: '2026-12-02' } })
    expect(recentReminderIds([once('09:45')], WED_10)).toEqual([REMINDER_ID_BASE])
    expect(recentReminderIds([once('07:00')], WED_10)).toEqual([])
  })

  it('keeps only the weekday id that rang', () => {
    const r: Reminder = { ...base, time: '09:30', repeat: { kind: 'weekdays', days: [MONDAY, WEDNESDAY] } }
    expect(recentReminderIds([r], WED_10)).toEqual([REMINDER_ID_BASE + WEDNESDAY])
  })

  it('keeps nothing for a disabled reminder', () => {
    expect(recentReminderIds([daily('09:30', false)], WED_10)).toEqual([])
  })
})
