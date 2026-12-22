import { describe, expect, it, vi } from 'vitest'
import { isValidSharedValue } from './sharedSettings'
import { isTimeZone, shareTimeZone, shiftToZone, zoneOffsetMs } from './timeZone'

const HOUR = 3_600_000
const WINTER = Date.parse('2026-12-22T20:30:00Z')
const SUMMER = Date.parse('2026-07-01T12:00:00Z')

describe('time zones', () => {
  it('knows IANA zones and refuses the rest', () => {
    expect(isTimeZone('America/New_York')).toBe(true)
    expect(isTimeZone('Mars/Base')).toBe(false)
    expect(isTimeZone('')).toBe(false)
    expect(isValidSharedValue('timeZone', 'Europe/Madrid')).toBe(true)
    expect(isValidSharedValue('timeZone', 'not a zone')).toBe(false)
  })

  it('gives the offset from UTC, with daylight saving', () => {
    expect(zoneOffsetMs('America/New_York', WINTER)).toBe(-5 * HOUR)
    expect(zoneOffsetMs('America/New_York', SUMMER)).toBe(-4 * HOUR)
    expect(zoneOffsetMs('Asia/Kolkata', WINTER)).toBe(5.5 * HOUR)
  })

  it('moves a moment so the local clock reads the zone clock', () => {
    const shifted = new Date(WINTER + shiftToZone('America/New_York', WINTER))
    expect([shifted.getHours(), shifted.getMinutes()]).toEqual([15, 30])
  })

  it('shares the device zone only when it changed', async () => {
    const values = new Map<string, string>()
    const store = { setting: (k: string) => values.get(k), setSetting: vi.fn(async (k: string, v: string) => void values.set(k, v)) }
    await shareTimeZone(store, 'America/New_York')
    await shareTimeZone(store, 'America/New_York')
    await shareTimeZone(store, 'Mars/Base')
    expect(store.setSetting).toHaveBeenCalledTimes(1)
  })
})
