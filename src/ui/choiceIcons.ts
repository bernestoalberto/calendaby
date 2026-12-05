import type { ChoiceIcon } from '../domain/choices.model'
import type { ChoiceIconComponent } from './choices.model'
import { BottleIcon, BreastIcon, ClockIcon, DiaperIcon, FaceIcon, ListIcon, MoonIcon, NoteIcon, PillIcon, PumpIcon, RulerIcon, SparkIcon, TodayIcon } from './icons'

/** The icon component for each icon id a `ui_choice` row may name. Nothing else lives here. */
export const CHOICE_ICON_COMPONENTS: Readonly<Record<ChoiceIcon, ChoiceIconComponent>> = {
  moon: MoonIcon,
  bottle: BottleIcon,
  diaper: DiaperIcon,
  pill: PillIcon,
  face: FaceIcon,
  breast: BreastIcon,
  pump: PumpIcon,
  ruler: RulerIcon,
  note: NoteIcon,
  clock: ClockIcon,
  list: ListIcon,
  today: TodayIcon,
  spark: SparkIcon,
}
