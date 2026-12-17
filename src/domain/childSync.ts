import { z } from 'zod'
import { DEFAULT_CHILD_ID, MAX_CHILDREN } from './children.js'
import { ChildProfileSchema } from './children.model.js'
import { PhotoSetting } from './photo.js'
import { isValidSharedValue } from './sharedSettings.js'
import {
  CHILD_FIELDS,
  CHILD_STATES,
  type ChildChangePlan,
  type ChildField,
  type ChildFieldChange,
  type ChildFieldRow,
  type ChildRoster,
  type ChildState,
} from './childSync.model.js'

/** Active extra babies a household shares; the first baby ('default') stays on the shared settings. */
export const MAX_HOUSEHOLD_CHILDREN = MAX_CHILDREN - 1
/** Hard ceiling on stored baby ids, hidden ones included, so hiding cannot grow the table without bound. */
const MAX_CHILD_IDS = 30
/** Field changes per request: every field of every extra baby, with room to spare. */
export const MAX_CHILD_CHANGES = 100
/** Photos are up to 64 KB each, so one request carries at most one per extra baby (about 600 KB). */
export const MAX_CHILD_PHOTO_CHANGES = MAX_HOUSEHOLD_CHILDREN
const ACTIVE: ChildState = 'active'
const HIDDEN: ChildState = 'hidden'
const DEFAULT_CHILD_MESSAGE = 'The first baby is shared through settings'
const INVALID_VALUE_MESSAGE = 'Invalid child field value'
const TOO_MANY_PHOTOS_MESSAGE = 'Too many photos in one request'

const ChildId = ChildProfileSchema.shape.id.refine((id) => id !== DEFAULT_CHILD_ID, { message: DEFAULT_CHILD_MESSAGE })

// The canonical shared-setting rules, so a second baby is checked exactly like the first.
const FIELD_RULE: Record<ChildField, (value: string) => boolean> = {
  name: (v) => isValidSharedValue('baby', v),
  birth: (v) => isValidSharedValue('birth', v),
  sex: (v) => isValidSharedValue('babySex', v),
  dayStart: (v) => isValidSharedValue('dayStart', v),
  nightStart: (v) => isValidSharedValue('nightStart', v),
  wakeWindows: (v) => isValidSharedValue('wakeWindows', v),
  napLength: (v) => isValidSharedValue('napLength', v),
  tummyGoal: (v) => isValidSharedValue('tummyGoal', v),
  photo: (v) => PhotoSetting.safeParse(v).success,
  state: (v) => (CHILD_STATES as readonly string[]).includes(v),
}

export const ChildFieldChangeSchema = z
  .object({
    childId: ChildId,
    field: z.enum(CHILD_FIELDS),
    value: z.string(),
    onlyIfMissing: z.boolean().optional(),
  })
  .refine((c) => FIELD_RULE[c.field](c.value), { message: INVALID_VALUE_MESSAGE })
  .transform((c) => (c.field === 'name' ? { ...c, value: c.value.trim() } : c))

export const ChildChangeBatch = z
  .array(ChildFieldChangeSchema)
  .max(MAX_CHILD_CHANGES)
  .refine((changes) => changes.filter((c) => c.field === 'photo').length <= MAX_CHILD_PHOTO_CHANGES, {
    message: TOO_MANY_PHOTOS_MESSAGE,
  })

function rosterOf(stored: readonly ChildFieldRow[]): ChildRoster {
  const ids = new Set(stored.map((r) => r.childId))
  const states = new Map(stored.filter((r) => r.field === 'state').map((r) => [r.childId, r.value]))
  const active = [...ids].filter((id) => states.get(id) !== HIDDEN).length
  return { ids, states, active }
}

function groupByChild(changes: readonly ChildFieldChange[]): Map<string, ChildFieldChange[]> {
  const groups = new Map<string, ChildFieldChange[]>()
  for (const c of changes) groups.set(c.childId, [...(groups.get(c.childId) ?? []), c])
  return groups
}

/** The state a baby ends in after a batch: later saves win, `onlyIfMissing` only fills an absent state. */
function stateAfter(group: readonly ChildFieldChange[], stored: string | undefined): string {
  let state = stored
  for (const c of group) {
    if (c.field === 'state' && (!c.onlyIfMissing || state === undefined)) state = c.value
  }
  return state ?? ACTIVE
}

/** The changes kept for one baby, or undefined when the whole group is refused. Updates the roster. */
function admitChild(roster: ChildRoster, id: string, group: ChildFieldChange[]): ChildFieldChange[] | undefined {
  const known = roster.ids.has(id)
  if (!known && (!group.some((c) => c.field === 'name') || roster.ids.size >= MAX_CHILD_IDS)) return undefined
  const wasActive = known && roster.states.get(id) !== HIDDEN
  let kept = group
  let after = stateAfter(group, roster.states.get(id))
  if (after === ACTIVE && !wasActive && roster.active >= MAX_HOUSEHOLD_CHILDREN) {
    // A new baby over the cap is refused; a hidden one stays hidden but its other edits still land.
    if (!known) return undefined
    kept = group.filter((c) => c.field !== 'state')
    after = HIDDEN
  }
  if (after === ACTIVE && !wasActive) roster.active += 1
  if (after === HIDDEN && wasActive) roster.active -= 1
  roster.ids.add(id)
  roster.states.set(id, after)
  return after === HIDDEN ? kept.filter((c) => c.field !== 'photo') : kept
}

/**
 * Applies the household caps to a batch: at most MAX_HOUSEHOLD_CHILDREN active extra babies (hidden ones do not count),
 * a new baby needs a name, and a hidden baby keeps no photo.
 */
export function planChildChanges(stored: readonly ChildFieldRow[], changes: readonly ChildFieldChange[]): ChildChangePlan {
  const roster = rosterOf(stored)
  const accepted: ChildFieldChange[] = []
  const clearPhotos: string[] = []
  // Hides free a slot first, so a batch that swaps one baby for another is not refused by order alone.
  const groups = [...groupByChild(changes)]
  const endsHidden = ([id, group]: [string, ChildFieldChange[]]) => stateAfter(group, roster.states.get(id)) === HIDDEN
  const ordered = [...groups.filter(endsHidden), ...groups.filter((g) => !endsHidden(g))]
  for (const [id, group] of ordered) {
    const kept = admitChild(roster, id, group)
    if (kept === undefined) continue
    accepted.push(...kept)
    if (roster.states.get(id) === HIDDEN) clearPhotos.push(id)
  }
  return { accepted, clearPhotos }
}
