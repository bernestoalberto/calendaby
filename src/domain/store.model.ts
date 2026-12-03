import type { SettingChange } from './sharedSettings'
import type { BabyEvent } from './events'

/** One page of the sync outbox: what to upload and which queue rows to clear once the server has it. */
export interface PendingBatch {
  events: BabyEvent[]
  deleted: string[]
  sent: { n: number; id: string }[]
  /** Queued puts whose stored body cannot be read; kept queued, never marked sent. */
  unreadable: number
  /** Ids of those unreadable rows, so a remote change to them can be fetched again once they clear. */
  unreadableIds: string[]
}

/** Why the pull cursor must go back to 0 later: changes were skipped and would otherwise never be fetched again. */
export interface RepullMarker {
  /** The build that skipped unreadable changes; a different build reads them again. */
  build: string | undefined
  /** Held-back ids whose remote change was skipped; re-pull once none of them is queued any more. */
  ids: string[]
}

/** One shared setting as it went up, so its version can be marked synced and a list's base set to what was sent. */
export interface SentSetting {
  key: string
  version: number
  value: string
}

/** Shared settings with an edit not yet sent, and what to mark synced once the server answers. */
export interface PendingSettings {
  changes: SettingChange[]
  sent: SentSetting[]
}

/** A setting value prepared for upload, with the last-synced list base when applicable. */
export interface OutgoingSetting {
  key: string
  value: string | null
  base?: string
}
