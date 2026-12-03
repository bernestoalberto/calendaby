import type { SleepAnnounceInput, SleepAnnouncement } from './sleepAnnounce.model.js'

export const SLEEP_NOTIFIED_KEY = 'sleepIssuesNotified'
export const SLEEP_NOTIFIED_KEEP = 50

/**
 * Which sleep problems to mark as announced, and what to say. Nothing is marked before the alert settings are loaded,
 * or a problem present at app open would count as announced without ever being shown.
 */
export function sleepAnnouncement({ loaded, problems, announced, reminders, access, featureOn }: SleepAnnounceInput): SleepAnnouncement | undefined {
  if (!loaded) return undefined
  const fresh = problems.filter((p) => !announced.has(p.key))
  if (fresh.length === 0) return undefined
  const all = [...new Set([...announced, ...fresh.map((p) => p.key)])]
  const active = reminders && access === 'granted' && featureOn
  return { announced: all, saved: all.slice(-SLEEP_NOTIFIED_KEEP), message: active ? fresh[0].message : undefined }
}
