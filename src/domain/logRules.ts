import type { BabyEvent, DraftEvent } from './events.js'
import type { LogAdvice } from './logRules.model.js'
import { isAutoWake, LATE_WAKE_MS } from './nightSleep.js'
import { sleepPairs, sleepSessions, type SleepSession } from './summary.js'

const MINUTE = 60_000

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** The sleep an automatic wake ended, when a wake at `at` could be the parent's own for that night. */
function replaceableNight(events: BabyEvent[], at: number): SleepSession | undefined {
  const last = sleepPairs(events).at(-1)
  if (!last?.end || !isAutoWake(last.end) || at > last.end.at + LATE_WAKE_MS) return undefined
  return { start: last.start.at, end: last.end.at }
}

function checkSleepDraft(
  draft: Extract<DraftEvent, { kind: 'sleep' }>,
  current: SleepSession | undefined,
): LogAdvice | undefined {
  if (draft.phase === 'start') {
    if (!current || draft.at < current.start) return undefined
    return {
      severity: 'error',
      message: `Already marked asleep since ${clock(current.start)}.`,
      suggestion: 'Tap Wake first if they woke up, or choose an earlier time.',
      action: 'wake',
    }
  }
  if (!current) {
    return {
      severity: 'error',
      message: 'Not marked as asleep right now.',
      suggestion: 'Log Sleep first, or use Past sleep to record both start and wake times.',
      action: 'sleep',
    }
  }
  if (draft.at <= current.start) {
    return {
      severity: 'error',
      message: `Wake-up must be after falling asleep (${clock(current.start)}).`,
      suggestion: 'Pick a time after they fell asleep.',
    }
  }
  return undefined
}

function enclosingCompletedSleep(sessions: readonly SleepSession[], at: number): SleepSession | undefined {
  return sessions.find((s) => s.end !== undefined && s.start < at && at < s.end)
}

function isAwakeOnlyEvent(draft: DraftEvent): boolean {
  if (draft.kind === 'activity') return true
  return draft.kind === 'feed' && draft.method === 'solids'
}

function checkAwakeOnlyDraft(
  draft: DraftEvent,
  sessions: readonly SleepSession[],
  current: SleepSession | undefined,
): LogAdvice | undefined {
  if (current && draft.at >= current.start) {
    const label = draft.kind === 'feed' ? 'solids' : 'active play'
    return {
      severity: 'error',
      message: `Baby is still marked asleep since ${clock(current.start)}.`,
      suggestion: `Log Wake first before recording ${label}, or adjust the time.`,
      action: 'wake',
    }
  }
  const pastSleep = enclosingCompletedSleep(sessions, draft.at)
  if (pastSleep?.end === undefined) return undefined
  return {
    severity: 'error',
    message: `That time is during a logged sleep (${clock(pastSleep.start)}–${clock(pastSleep.end)}).`,
    suggestion: 'Adjust the time to when they were awake, or edit the sleep entry.',
  }
}

const SLEEP_INFO_KINDS = new Set<DraftEvent['kind']>(['feed', 'diaper', 'med', 'track'])

/**
 * Checks whether a draft event makes sense given `now` and the baby's current/past sleep state.
 * Returns `error` when the entry contradicts reality (future time, activity while asleep, double sleep),
 * or `info` when an entry is allowed during sleep (dreamfeed, diaper, med, custom tracker).
 */
export function checkLogRule(draft: DraftEvent, events: BabyEvent[], now: number): LogAdvice | undefined {
  if (draft.kind !== 'vaccine' && draft.kind !== 'milestone' && draft.at > now + MINUTE) {
    return {
      severity: 'error',
      message: 'That time is in the future.',
      suggestion: 'Calendaby logs what already happened — pick now or an earlier time.',
    }
  }

  const sessions = sleepSessions(events)
  const last = sessions.at(-1)
  const current = last && last.end === undefined ? last : undefined

  if (draft.kind === 'sleep') {
    const night = draft.phase === 'end' ? replaceableNight(events, draft.at) : undefined
    return checkSleepDraft(draft, current ?? night)
  }
  if (isAwakeOnlyEvent(draft)) return checkAwakeOnlyDraft(draft, sessions, current)

  if (current && draft.at >= current.start && SLEEP_INFO_KINDS.has(draft.kind)) {
    return {
      severity: 'info',
      message: `Baby is marked asleep since ${clock(current.start)}.`,
      suggestion: 'Logging this keeps the sleep running — tap Wake if they woke up.',
      action: 'wake',
    }
  }

  return undefined
}
