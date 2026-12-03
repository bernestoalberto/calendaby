import type { BuildInfo, SyncPosition, SyncResult, SyncRunCounts, SyncStamp, SyncStatus } from '../domain/sync.model'

const HOUSEHOLD_PREFIX_LENGTH = 6
const SEPARATOR = ' · '
const NO_SYNC_YET = 'No sync yet'
const NO_OK_SYNC_YET = 'no ok sync yet'
const NO_HOUSEHOLD = 'none'

/** A stamp for a non-zero count, otherwise the previous one, so a quiet poll does not wipe the evidence. */
const stamp = (count: number, at: number, previous: SyncStamp | undefined): SyncStamp | undefined => (count > 0 ? { count, at } : previous)

/** The status after a successful run. */
export function succeededStatus(prev: SyncStatus, result: SyncResult, now: number): SyncStatus {
  const { waiting, seq, household } = result
  return {
    state: 'idle',
    lastAt: now,
    position: { waiting, seq, household },
    lastRun: { sent: result.pushed, received: result.fromOthers, pulled: result.pulled, heldBack: result.heldBack, skipped: result.skipped, at: now },
    lastSent: stamp(result.pushed, now, prev.lastSent),
    lastReceived: stamp(result.fromOthers, now, prev.lastReceived),
  }
}

/** The status after a failed run: the last good numbers stay, the position is the freshly read one when available. */
export function failedStatus(prev: SyncStatus, error: string, position: SyncPosition | undefined): SyncStatus {
  return { ...prev, state: 'error', error, position: position ?? prev.position }
}

function positionText({ waiting, seq, household }: SyncPosition): string {
  const local = household?.slice(0, HOUSEHOLD_PREFIX_LENGTH) ?? NO_HOUSEHOLD
  return [`Waiting ${waiting}`, `seq ${seq}`, `local ${local}`].join(SEPARATOR)
}

const runText = (run: SyncRunCounts) => `sent ${run.sent}${SEPARATOR}received ${run.received}`

function outcomeText(status: SyncStatus, clock: (ms: number) => string): string | undefined {
  const run = status.lastRun
  if (status.state === 'error') {
    const lastOk = run ? `last ok ${clock(run.at)}: ${runText(run)}` : NO_OK_SYNC_YET
    return `error: ${status.error ?? ''}${SEPARATOR}${lastOk}`
  }
  if (!run) return undefined
  return `${runText(run)} new of ${run.pulled}${SEPARATOR}held back ${run.heldBack}${SEPARATOR}skipped ${run.skipped}`
}

const stampText = (label: string, s: SyncStamp | undefined, clock: (ms: number) => string) => s && `${label} ${s.count} at ${clock(s.at)}`

/** One muted line for the Family card: where a sync stands, so a silent failure between phones can be found. */
export function syncDiagnosticsText(status: SyncStatus, build: BuildInfo, clock: (ms: number) => string): string {
  const parts = [
    status.position ? positionText(status.position) : NO_SYNC_YET,
    outcomeText(status, clock),
    stampText('last sent', status.lastSent, clock),
    stampText('last received', status.lastReceived, clock),
    `build ${build.sha} ${build.date}`,
  ]
  return parts.filter((p): p is string => Boolean(p)).join(SEPARATOR)
}
