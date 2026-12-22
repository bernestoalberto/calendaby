import { createContext, useContext } from 'react'
import type { NotePhotoAccess } from './notePhoto.model'

const NONE: NotePhotoAccess = { load: async () => undefined, save: async () => undefined }

/** Where note photos are read and kept; without a provider a component renders with none, as in tests. */
export const NotePhotoContext = createContext<NotePhotoAccess>(NONE)

export const useNotePhotos = (): NotePhotoAccess => useContext(NotePhotoContext)
