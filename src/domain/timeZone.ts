import type { SettingStore } from './timeZone.model.js'

export const TIME_ZONE_KEY = 'timeZone'

/** Whether `zone` is an IANA time zone this runtime knows, such as "America/New_York". */
export function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return zone.length > 0
  } catch {
    return false
  }
}

/** How far `zone`'s wall clock is ahead of UTC at `at`, in ms (New York in winter: -5 h). */
export function zoneOffsetMs(zone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(at))
  const part = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value)
  const wall = Date.UTC(part('year'), part('month') - 1, part('day'), part('hour'), part('minute'), part('second'))
  return wall - Math.floor(at / 1000) * 1000
}

/**
 * How far to move a moment so that this process's local clock reads what `zone`'s clock reads. Code that resolves
 * "at 3" with local Date methods then gets 3 o'clock in `zone`; subtract the same amount from what it returns.
 */
export function shiftToZone(zone: string, at: number): number {
  const localOffset = -new Date(at).getTimezoneOffset() * 60_000
  return zoneOffsetMs(zone, at) - localOffset
}

/** The device's time zone, shared with the household so the server reads spoken times ("at 3") in it. */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export async function shareTimeZone(store: SettingStore, zone: string): Promise<void> {
  if (isTimeZone(zone) && store.setting(TIME_ZONE_KEY) !== zone) await store.setSetting(TIME_ZONE_KEY, zone)
}
