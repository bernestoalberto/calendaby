import type { Theme } from '../domain/theme'
import type { BackgroundPhotoResult } from '../state/backgroundPhoto.model'
import type { BackgroundOutcome } from './backgroundChoice.model'

const UPLOAD_LABEL = 'Upload photo'
const CHANGE_LABEL = 'Change photo'
const BUSY_LABEL = 'Shrinking…'

/** A saved photo becomes the background; a failed save keeps the old theme and reports why. */
export function afterPhotoSaved(theme: Theme, result: BackgroundPhotoResult): BackgroundOutcome {
  return result.ok ? { theme: { ...theme, background: 'photo' } } : { error: result.reason }
}

/** With the photo gone, a photo background falls back to gingham; any other choice stays. */
export function afterPhotoRemoved(theme: Theme, result: BackgroundPhotoResult): BackgroundOutcome {
  if (!result.ok) return { error: result.reason }
  return { theme: theme.background === 'photo' ? { ...theme, background: 'gingham' } : theme }
}

/** The choice to mark as selected: Photo without a usable photo draws gingham, so it shows gingham and a tap on Photo opens the picker. */
export function shownBackground(background: Theme['background'], hasPhoto: boolean): Theme['background'] {
  return background === 'photo' && !hasPhoto ? 'gingham' : background
}

export function photoButtonLabel(hasPhoto: boolean, busy: boolean): string {
  if (busy) return BUSY_LABEL
  return hasPhoto ? CHANGE_LABEL : UPLOAD_LABEL
}
