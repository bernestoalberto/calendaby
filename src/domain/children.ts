import type { ChildProfile } from './children.model.js'
import type { BabyEvent } from './events.js'
import { withoutSupersededWakes } from './nightSleep.js'

export const DEFAULT_CHILD_ID = 'default'
export const MAX_CHILDREN = 10

/** The active id when that baby is still listed, otherwise the first baby (removed elsewhere or dropped on a move). */
export function activeChildIdOrDefault(children: readonly ChildProfile[], activeId: string): string {
  return children.some((c) => c.id === activeId) ? activeId : DEFAULT_CHILD_ID
}

/**
 * The baby the screens show. Until the list has loaded, the chosen id is kept (with the first baby's settings), so a
 * log made in that moment is not filed under the first baby.
 */
export function resolveActiveChild(children: readonly ChildProfile[], activeId: string, loaded: boolean): ChildProfile {
  const id = loaded ? activeChildIdOrDefault(children, activeId) : activeId
  return children.find((c) => c.id === id) ?? { ...children[0], id }
}

/** One baby's entries as the screens read them: without an automatic night wake a parent's own has replaced. */
export function eventsForChild(events: readonly BabyEvent[], childId: string): BabyEvent[] {
  return withoutSupersededWakes(events.filter((e) => (e.childId ?? DEFAULT_CHILD_ID) === childId))
}
