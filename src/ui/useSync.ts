import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react'
import { callBackend } from '../agents/remote'
import type { SqliteEventStore } from '../domain/store'
import { syncNotePhotos } from '../domain/notePhotoSync'
import { hasSyncChanges, newSyncProgress, readSyncPosition, syncOnce } from '../domain/sync'
import type { SyncStatus } from '../domain/sync.model'
import { failedStatus, succeededStatus } from './syncDiagnostics'

const FALLBACK_ERROR = 'Could not sync'
const EVERY_MS = 30_000
const SOON_MS = 1_500

async function performSync(
  store: SqliteEventStore,
  setStatus: Dispatch<SetStateAction<SyncStatus>>,
  progress: ReturnType<typeof newSyncProgress>,
): Promise<void> {
  try {
    const call = (op: string, body: unknown) => callBackend(op, body)
    const result = await syncOnce(store, call, progress)
    // Pictures are best effort and never fail the event sync; an older server just keeps them on this phone.
    const photos = await syncNotePhotos(store, call).catch(() => undefined)
    // A fetched picture is a change the screen has to show.
    progress.pulled += photos?.fetched ?? 0
    const now = Date.now()
    setStatus((s) => succeededStatus(s, result, now))
  } catch (err) {
    // Offline is normal for a phone; keep what was last known and say so, the next trigger retries.
    const message = err instanceof Error ? err.message : FALLBACK_ERROR
    const position = await readSyncPosition(store)
    setStatus((s) => failedStatus(s, message, position))
  }
}

/**
 * Keeps this phone in step with its household while the app is open: right after a local change, when the app comes
 * back to the front, when the network returns, and every 30 seconds. `onChanged` runs when other phones' changes arrived.
 */
export function useSync(store: SqliteEventStore, enabled: boolean, onChanged: () => void) {
  const [status, setStatus] = useState<SyncStatus>({ state: 'idle' })
  const running = useRef(false)
  const again = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  async function run(): Promise<void> {
    if (!enabled) return
    if (running.current) {
      again.current = true
      return
    }
    running.current = true
    setStatus((s) => ({ ...s, state: 'syncing' }))
    const progress = newSyncProgress()
    try {
      await performSync(store, setStatus, progress)
    } finally {
      // Released before the callback, so a throwing onChanged cannot stop every later sync.
      running.current = false
      const rerun = again.current
      again.current = false
      try {
        // Also after a failure: whatever was already written to the phone must reach the screen.
        if (hasSyncChanges(progress)) onChanged()
      } finally {
        if (rerun) void run()
      }
    }
  }

  // The triggers below are set up once per sign-in state; they always call the newest run, never a stale one.
  const latest = useRef(run)
  useEffect(() => {
    latest.current = run
  })

  useEffect(() => {
    if (!enabled) return
    const go = () => void latest.current()
    go()
    const every = setInterval(go, EVERY_MS)
    const onVisible = () => document.visibilityState === 'visible' && go()
    const onOnline = go
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    return () => {
      clearInterval(every)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
    }
  }, [enabled])

  useEffect(() => () => clearTimeout(timer.current), [])

  /** After a local change: wait a moment so a burst of taps goes up as one request. */
  function soon(): void {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => void run(), SOON_MS)
  }

  return { status: enabled ? status : ({ state: 'off' } as SyncStatus), now: run, soon }
}
