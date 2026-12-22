export interface NotePhotoAccess {
  /** The picture kept for this id on this phone, or undefined while it has not arrived. */
  load: (id: string) => Promise<string | undefined>
  /** Keeps a picture taken on this phone and queues it for the household. */
  save: (id: string, photo: string) => Promise<void>
}
