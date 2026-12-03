import { formatWakeWindows, isDayPair, parseClockMin, parseSchedule, type WakeWindows } from '../domain/schedule'
import type { DraftState, HoursMessage, NameBlur } from './scheduleDrafts.model'

// Writing an unchanged shared setting marks it edited, which would override the family's value on the next sync.

/** The value to save, or undefined when it matches what is already stored. */
export function changedWakeWindows(saved: string, next: WakeWindows): string | undefined {
  const value = formatWakeWindows(next)
  return value === formatWakeWindows(parseSchedule({ wakeWindows: saved }).wakeWindows) ? undefined : value
}

/** The value to save, or undefined when it matches what is already stored. */
export function changedNapLength(saved: string, next: number | null): string | undefined {
  const current = parseSchedule({ napLength: saved }).napLength
  if (next === current) return undefined
  return next === null ? '' : String(next)
}

/** Discards the typing once the saved value changes (a co-parent's edit wins), so it cannot come back. */
export function syncDraft(state: DraftState, saved: string): DraftState {
  return state.base === saved ? state : { base: saved, draft: saved }
}

export function blurName(saved: string, draft: string): NameBlur {
  const name = draft.trim()
  if (name === '' || name === saved) return { state: { base: saved, draft: saved } }
  // Based on the new name, so a later rename back to the old one cannot revive this draft.
  return { state: { base: name, draft: name }, save: name }
}

export function hoursError(day: string, night: string): string | undefined {
  const dayMin = parseClockMin(day)
  const nightMin = parseClockMin(night)
  if (dayMin === undefined || nightMin === undefined) return 'Enter both a day start time and a night start time.'
  return isDayPair(dayMin, nightMin) ? undefined : 'Day start must be earlier than night start.'
}

const clockOf = (min: number) => [Math.floor(min / 60), min % 60].map((n) => String(n).padStart(2, '0')).join(':')

function fallbackNote(day: string, night: string): string {
  const used = parseSchedule({ dayStart: day, nightStart: night })
  return ` Using ${clockOf(used.dayStartMin)} and ${clockOf(used.nightStartMin)} until this is fixed.`
}

export function hoursMessage(draftErr: string | undefined, day: string, night: string): HoursMessage | undefined {
  const savedErr = hoursError(day, night)
  const error = draftErr ?? savedErr
  if (error === undefined) return undefined
  const note = savedErr ? fallbackNote(day, night) : ''
  return { text: error + note, typed: draftErr !== undefined }
}
