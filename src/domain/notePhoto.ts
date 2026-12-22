import { z } from 'zod'
import { BackgroundPhotoDataUrl } from './photo.js'

/** A random hex id from `randomId()`; the event holds this, the picture lives apart from it. */
export const NotePhotoId = z.string().regex(/^[a-f0-9]{32}$/)

/** The most note photos one household can keep on the server. */
export const NOTE_PHOTO_LIMIT = 100

/** A note photo as the server accepts it: a JPEG data URL up to 400 KB. */
export const NotePhotoData = BackgroundPhotoDataUrl
