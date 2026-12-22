/** A photo taken on this phone that the household server does not have yet. */
export type PendingNotePhoto = {
  id: string
  photo: string
}

/** What one round of photo syncing did. */
export interface NotePhotoSyncResult {
  uploaded: number
  fetched: number
}
