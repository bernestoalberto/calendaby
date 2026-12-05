import { BackgroundPhotoDataUrl } from '../domain/photo'
import type { BackgroundPhoto, BackgroundPhotoResult, BackgroundPhotoRoot, BackgroundPhotoStore } from './backgroundPhoto.model'

/** On-device only: this key is deliberately absent from the shared settings list. */
export const BACKGROUND_PHOTO_KEY = 'backgroundPhoto'
/** CSS custom property holding `url("data:...")`; unset means the gingham look. */
export const BACKGROUND_PHOTO_VAR = '--bg-photo'
const NO_PHOTO = ''
const SAVE_FAILED_REASON = 'The background could not be saved'
const UNUSABLE_PHOTO_LOG = 'Stored background photo is unusable; showing the default look'

function reasonOf(err: unknown): string {
  return err instanceof Error && err.message ? err.message : SAVE_FAILED_REASON
}

/** Holds the on-device background photo, keeps it Zod-valid on read and write, and mirrors it onto the page. */
export function createBackgroundPhoto(store: BackgroundPhotoStore, root: BackgroundPhotoRoot): BackgroundPhoto {
  let photo = NO_PHOTO

  function apply(next: string): void {
    photo = next
    if (next) root.style.setProperty(BACKGROUND_PHOTO_VAR, `url("${next}")`)
    else root.style.removeProperty(BACKGROUND_PHOTO_VAR)
  }

  async function write(value: string): Promise<BackgroundPhotoResult> {
    try {
      await store.setSetting(BACKGROUND_PHOTO_KEY, value)
    } catch (err: unknown) {
      return { ok: false, reason: reasonOf(err) }
    }
    apply(value)
    return { ok: true }
  }

  return {
    async load() {
      const stored = await store.getSetting(BACKGROUND_PHOTO_KEY)
      const parsed = BackgroundPhotoDataUrl.safeParse(stored)
      if (stored && !parsed.success) console.warn(UNUSABLE_PHOTO_LOG, parsed.error)
      apply(parsed.success ? parsed.data : NO_PHOTO)
      return photo
    },
    async save(dataUrl) {
      const parsed = BackgroundPhotoDataUrl.safeParse(dataUrl)
      if (!parsed.success) return { ok: false, reason: parsed.error.issues[0]?.message ?? SAVE_FAILED_REASON }
      return write(parsed.data)
    },
    clear: () => write(NO_PHOTO),
    current: () => photo,
  }
}
