import type { Theme } from '../domain/theme'
import type { BackgroundPhoto } from '../state/backgroundPhoto.model'

/** Props of the Appearance card's background row: the theme, the optional on-device photo and its callbacks. */
export interface BackgroundRowProps {
  readonly theme: Theme
  /** Without it the Photo choice is hidden. */
  readonly photo?: BackgroundPhoto
  readonly onTheme: (t: Theme) => void
  readonly hasPhoto: boolean
  readonly onPhotoChanged: () => void
}

/** What the Appearance card does next: show a new theme, or keep the old one and show why. */
export type BackgroundOutcome = { theme: Theme; error?: never } | { error: string; theme?: never }