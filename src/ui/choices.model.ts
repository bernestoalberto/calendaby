import type { ComponentType, SVGProps } from 'react'
import type { ChoiceGroup, FeatureOn, UiChoice } from '../domain/choices.model'

/** Reads a group's option list; the app passes the store's copy, tests and isolated renders get the seed rows. */
export type ChoicesReader = (group: ChoiceGroup, on?: FeatureOn) => UiChoice[]

/** The part of the store the choices reader needs. */
export interface ChoicesSource {
  choices: ChoicesReader
}

/** An icon a choice row can name. */
export type ChoiceIconComponent = ComponentType<Readonly<SVGProps<SVGSVGElement>>>
