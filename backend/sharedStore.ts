import { openShared, type SharedStore } from './household.js'

let opening: Promise<SharedStore> | undefined

/** One shared store per server process. A failed open (Turso not configured, network) is retried on the next request instead of cached. */
export function sharedStore(): Promise<SharedStore> {
  opening ??= openShared().catch((err: unknown) => {
    opening = undefined
    throw err
  })
  return opening
}
