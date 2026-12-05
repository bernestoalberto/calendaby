import { createContext, useContext } from 'react'
import { resolveChoices } from '../domain/choices'
import { ALWAYS_ON } from '../domain/featureList'
import type { ChoiceGroup, FeatureOn, UiChoice } from '../domain/choices.model'
import type { ChoicesReader, ChoicesSource } from './choices.model'

const NO_STORED_ROWS: readonly UiChoice[] = []

/** With no provider, every group falls back to its seed rows, so a component renders on its own in tests. */
const seedChoices: ChoicesReader = (group, on = ALWAYS_ON) => resolveChoices(group, NO_STORED_ROWS, on)

export const ChoicesContext = createContext<ChoicesReader>(seedChoices)

/** The reader the app provides: the store's in-memory choices. */
export const storeChoicesReader =
  (source: ChoicesSource): ChoicesReader =>
  (group, on) =>
    source.choices(group, on)

/** A group's option list, filtered by `on` (any-of on each row's features). */
export function useChoices(group: ChoiceGroup, on?: FeatureOn): UiChoice[] {
  return useContext(ChoicesContext)(group, on)
}
