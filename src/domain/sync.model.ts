/** Where this phone stands with its household, read from the local database. */
export interface SyncPosition {
  /** Local changes still queued for upload. */
  waiting: number
  /** The last server change number this phone has seen. */
  seq: number
  /** The household id stored on this phone (may differ from what the server reports elsewhere). */
  household: string | undefined
}

/** What one sync run did, plus where this phone stands afterwards. */
export interface SyncResult extends SyncPosition {
  pushed: number
  /** Remote changes applied, including this phone's own uploads echoed back by the server. */
  pulled: number
  /** Changes received that this run did not upload: what actually came from other phones. */
  fromOthers: number
  /** The family changed the baby's name, birth date or goal: the screen needs to read them again. */
  settingsChanged: boolean
}

/** A count with the time it happened. */
export interface SyncStamp {
  count: number
  at: number
}

/** The counts of the last run that succeeded. */
export interface SyncRunCounts {
  sent: number
  /** Changes from other phones. */
  received: number
  /** Everything the server sent back, echoes included. */
  pulled: number
  at: number
}

export interface SyncStatus {
  state: 'off' | 'idle' | 'syncing' | 'error'
  lastAt?: number
  error?: string
  /** Kept up to date on success and, when it can be read, on failure too. */
  position?: SyncPosition
  /** The last successful run; kept when a later run fails. */
  lastRun?: SyncRunCounts
  /** The last run that sent anything, so a quiet 30-second poll does not hide it. */
  lastSent?: SyncStamp
  /** The last run that received anything from other phones. */
  lastReceived?: SyncStamp
}

export interface BuildInfo {
  sha: string
  /** UTC build date and time, so two uncommitted builds still differ. */
  date: string
}
