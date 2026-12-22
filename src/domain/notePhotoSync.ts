import { z } from 'zod'
import type { NotePhotoSyncResult } from './notePhoto.model.js'
import type { SqliteEventStore } from './store'
import type { Call } from './sync'

/** Per round, so a long backlog never holds up the next event sync. */
const PHOTOS_PER_ROUND = 5
const NOT_THERE = 'The household does not have that photo yet'
const countDone = (results: readonly PromiseSettledResult<unknown>[]): number => results.filter((r) => r.status === 'fulfilled').length
const FetchedPhoto = z.object({ photo: z.string() })

/** Downloads that failed since the app opened; they go last, so a few lost photos never block the rest. */
const failedDownloads = new WeakMap<SqliteEventStore, Set<string>>()

/** The ids of every note photo the events mention. */
function mentionedIds(store: SqliteEventStore): string[] {
  return [...new Set(store.list().flatMap((e) => (e.kind === 'note' && e.photo ? [e.photo] : [])))]
}

/**
 * Sends this phone's new photos to the household and fetches the ones other parents attached. Both are best effort:
 * a failure leaves the photo queued or missing and the next round tries again, so syncing events never waits on it.
 */
export async function syncNotePhotos(store: SqliteEventStore, call: Call): Promise<NotePhotoSyncResult> {
  const mentioned = mentionedIds(store)
  // A photo that was picked and then removed, or whose note was never saved, stays on this phone.
  const toSend = (await store.pendingNotePhotoIds()).filter((id) => mentioned.includes(id)).slice(0, PHOTOS_PER_ROUND)
  const uploads = await Promise.allSettled(
    toSend.map(async (id) => {
      await call('putNotePhoto', { id, photo: await store.getNotePhoto(id) })
      await store.markNotePhotoUploaded(id)
    }),
  )
  const failed = failedDownloads.get(store) ?? new Set<string>()
  failedDownloads.set(store, failed)
  const missing = await store.missingNotePhotoIds(mentioned)
  const wanted = missing.sort((a, b) => Number(failed.has(a)) - Number(failed.has(b))).slice(0, PHOTOS_PER_ROUND)
  const downloads = await Promise.allSettled(
    wanted.map(async (id) => {
      const { photo } = FetchedPhoto.parse(await call('getNotePhoto', { id }))
      if (!photo) throw new Error(NOT_THERE)
      await store.cacheNotePhoto(id, photo)
    }),
  )
  downloads.forEach((result, i) => {
    if (result.status === 'rejected') failed.add(wanted[i])
  })
  // A failure (offline, household full, not uploaded yet) leaves the photo queued or missing for the next round.
  return { uploaded: countDone(uploads), fetched: countDone(downloads) }
}
