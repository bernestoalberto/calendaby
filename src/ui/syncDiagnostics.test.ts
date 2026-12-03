import { describe, expect, it } from 'vitest'
import type { SyncResult, SyncStatus } from '../domain/sync.model'
import { failedStatus, succeededStatus, syncDiagnosticsText } from './syncDiagnostics'

const BUILD = { sha: 'abc1234', date: '2026-12-03 13:40 UTC' }
const clock = (ms: number) => `t${ms}`
const RESULT: SyncResult = { pushed: 2, pulled: 5, fromOthers: 3, settingsChanged: false, heldBack: 0, skipped: 0, waiting: 1, seq: 42, household: 'abcdef123456' }
const QUIET: SyncResult = { ...RESULT, pushed: 0, pulled: 0, fromOthers: 0 }

describe('succeededStatus', () => {
  it('records the run, the position and stamps non-zero counts', () => {
    const s = succeededStatus({ state: 'syncing' }, RESULT, 100)
    expect(s).toEqual({
      state: 'idle',
      lastAt: 100,
      position: { waiting: 1, seq: 42, household: 'abcdef123456' },
      lastRun: { sent: 2, received: 3, pulled: 5, heldBack: 0, skipped: 0, at: 100 },
      lastSent: { count: 2, at: 100 },
      lastReceived: { count: 3, at: 100 },
    })
  })

  it('keeps the last non-zero sent and received through a quiet poll', () => {
    const s = succeededStatus(succeededStatus({ state: 'idle' }, RESULT, 100), QUIET, 200)
    expect(s.lastSent).toEqual({ count: 2, at: 100 })
    expect(s.lastReceived).toEqual({ count: 3, at: 100 })
    expect(s.lastRun).toEqual({ sent: 0, received: 0, pulled: 0, heldBack: 0, skipped: 0, at: 200 })
  })
})

describe('failedStatus', () => {
  it('keeps the last good run and takes the freshly read position', () => {
    const before = succeededStatus({ state: 'idle' }, RESULT, 100)
    const s = failedStatus(before, 'offline', { waiting: 4, seq: 42, household: 'abcdef123456' })
    expect(s).toMatchObject({ state: 'error', error: 'offline', lastRun: { sent: 2, received: 3, pulled: 5, at: 100 }, position: { waiting: 4 } })
  })

  it('keeps the old position when it could not be read', () => {
    const before: SyncStatus = { state: 'idle', position: { waiting: 1, seq: 2, household: 'h' } }
    expect(failedStatus(before, 'boom', undefined).position).toEqual({ waiting: 1, seq: 2, household: 'h' })
  })
})

describe('syncDiagnosticsText', () => {
  it('shows position, this run, history and build after a good sync', () => {
    expect(syncDiagnosticsText(succeededStatus({ state: 'idle' }, RESULT, 100), BUILD, clock)).toBe(
      'Waiting 1 · seq 42 · local abcdef · sent 2 · received 3 new of 5 · held back 0 · skipped 0 · last sent 2 at t100 · last received 3 at t100 · build abc1234 2026-12-03 13:40 UTC',
    )
  })

  it('on error shows the current position, the error and the last good run with its time', () => {
    const before = succeededStatus({ state: 'idle' }, QUIET, 100)
    const s = failedStatus(before, 'offline', { waiting: 4, seq: 42, household: undefined })
    expect(syncDiagnosticsText(s, BUILD, clock)).toBe(
      'Waiting 4 · seq 42 · local none · error: offline · last ok t100: sent 0 · received 0 · build abc1234 2026-12-03 13:40 UTC',
    )
  })

  it('on error with no good run yet still shows the position', () => {
    const s = failedStatus({ state: 'syncing' }, '402', { waiting: 7, seq: 0, household: undefined })
    expect(syncDiagnosticsText(s, BUILD, clock)).toBe('Waiting 7 · seq 0 · local none · error: 402 · no ok sync yet · build abc1234 2026-12-03 13:40 UTC')
  })

  it('shows only the build before anything is known', () => {
    expect(syncDiagnosticsText({ state: 'idle' }, BUILD, clock)).toBe('No sync yet · build abc1234 2026-12-03 13:40 UTC')
  })


  it('shows held-back and skipped counts so the parent sees entries are not reaching the other phone', () => {
    const s = succeededStatus({ state: 'idle' }, { ...RESULT, heldBack: 2, skipped: 1 }, 100)
    expect(syncDiagnosticsText(s, BUILD, clock)).toContain('held back 2 · skipped 1')
  })
})