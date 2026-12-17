import type { ChildProfile, NewChildInput } from '../domain/children.model'
import type { ChildProfilePatch } from '../domain/childStore.model'
import type { SqliteEventStore } from '../domain/store'

/** The store calls the baby list needs, so tests can pass a small fake. */
export type ChildListPort = Pick<SqliteEventStore, 'listChildren' | 'addChild' | 'updateChild' | 'removeChild'>

export interface ChildListHooks {
  /** Shows a failed write to the parent. */
  onError: (message: string) => void
  /** Asks for a sync soon, after a local change. */
  requestSync: () => void
}

export interface ChildList {
  children: ChildProfile[]
  /** False until the table was read once (or the read failed), so the chosen baby is not replaced too early. */
  loaded: boolean
  reload: () => Promise<void>
  add: (input: NewChildInput) => Promise<ChildProfile | undefined>
  update: (id: string, patch: ChildProfilePatch) => Promise<void>
  remove: (id: string) => Promise<boolean>
}
