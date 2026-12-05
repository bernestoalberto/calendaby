import type { ChoiceIcon } from '../domain/choices.model'
import type { ChoiceIconComponent } from './choices.model'
import { BottleIcon, DiaperIcon, FaceIcon, MoonIcon, PillIcon } from './icons'

/** The icon component for each icon id a `ui_choice` row may name. Nothing else lives here. */
export const CHOICE_ICON_COMPONENTS: Readonly<Record<ChoiceIcon, ChoiceIconComponent>> = {
  moon: MoonIcon,
  bottle: BottleIcon,
  diaper: DiaperIcon,
  pill: PillIcon,
  face: FaceIcon,
}
