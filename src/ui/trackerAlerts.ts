import type { TrackerDef } from '../domain/trackerStore.model'
import type { TrackerField } from '../domain/trackerSync.model'
import type { TrackerAlertDraft, TrackerAlertFieldsPick, ValidationResult } from './trackerAlerts.model'

export function alertSummary(t: Pick<TrackerDef, 'alertMin' | 'alertRepeat' | 'alertVibrate' | 'alertHaptic'>): string {
  if (!t.alertMin) return 'Off'
  const repeat = t.alertRepeat ? 'repeating' : 'once'
  return `${t.alertMin}m · ${repeat} · vibrate ${t.alertVibrate} · haptic ${t.alertHaptic}`
}

export function parseAlertMinutes(raw: string): ValidationResult<number | null> {
  const clean = raw.trim()
  if (clean === '') return { ok: true, value: null }
  if (!/^[1-9]\d{0,3}$/.test(clean) || Number(clean) > 1440) {
    return { ok: false, error: 'Timer alert must be a whole number (1–1440 min)' }
  }
  return { ok: true, value: Number(clean) }
}

export function parseHapticPatternInput(raw: string): ValidationResult<string> {
  const clean = raw.trim()
  if (clean === '') return { ok: true, value: '' }
  const parts = clean.split(',').map((s) => s.trim())
  if (parts.length > 10 || !parts.every((p) => /^[1-9]\d{1,3}$/.test(p) && Number(p) >= 10 && Number(p) <= 2000)) {
    return { ok: false, error: 'Haptic pattern must be up to 10 ms numbers (10–2000), e.g. 200, 100, 200' }
  }
  return { ok: true, value: parts.join(', ') }
}

export function initialAlertDraft(t: TrackerAlertFieldsPick): TrackerAlertDraft {
  return {
    alertMin: t.alertMin === null ? '' : String(t.alertMin),
    alertRepeat: t.alertRepeat,
    alertVibrate: t.alertVibrate,
    alertHaptic: t.alertHaptic,
    alertHapticPattern: t.alertHapticPattern,
    alertMessage: t.alertMessage,
  }
}

export function alertDraftDirty(t: TrackerAlertFieldsPick, draft: TrackerAlertDraft): boolean {
  const initialMin = t.alertMin === null ? '' : String(t.alertMin)
  return (
    draft.alertMin.trim() !== initialMin ||
    draft.alertRepeat !== t.alertRepeat ||
    draft.alertVibrate !== t.alertVibrate ||
    draft.alertHaptic !== t.alertHaptic ||
    draft.alertHapticPattern.trim() !== t.alertHapticPattern ||
    draft.alertMessage.trim() !== t.alertMessage
  )
}

export function collectAlertUpdates(
  t: TrackerAlertFieldsPick,
  draft: TrackerAlertDraft,
): { ok: true; updates: [TrackerField, string][] } | { ok: false; error: string } {
  const parsed = parseAlertMinutes(draft.alertMin)
  if (!parsed.ok) return parsed
  const parsedPattern = parseHapticPatternInput(draft.alertHapticPattern)
  if (!parsedPattern.ok) return parsedPattern
  const initialMin = t.alertMin === null ? '' : String(t.alertMin)
  const nextMin = parsed.value === null ? '' : String(parsed.value)
  const updates: [TrackerField, string][] = []
  if (nextMin !== initialMin) updates.push(['alertMin', nextMin])
  if (draft.alertRepeat !== t.alertRepeat) updates.push(['alertRepeat', draft.alertRepeat ? '1' : ''])
  if (draft.alertVibrate !== t.alertVibrate) updates.push(['alertVibrate', draft.alertVibrate])
  if (draft.alertHaptic !== t.alertHaptic) updates.push(['alertHaptic', draft.alertHaptic])
  if (parsedPattern.value !== t.alertHapticPattern) updates.push(['alertHapticPattern', parsedPattern.value])
  const cleanMsg = draft.alertMessage.trim().slice(0, 120)
  if (cleanMsg !== t.alertMessage) updates.push(['alertMessage', cleanMsg])
  return { ok: true, updates }
}

export function applyTrackerUpdates(
  trackerId: string,
  updates: readonly [TrackerField, string][],
  onUpdate: (trackerId: string, field: TrackerField, value: string) => Promise<void>,
): Promise<void> {
  return updates.reduce<Promise<void>>((done, [field, value]) => done.then(() => onUpdate(trackerId, field, value)), Promise.resolve())
}
