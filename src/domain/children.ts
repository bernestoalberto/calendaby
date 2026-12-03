import { ChildProfileSchema, type ChildProfile, type NewChildInput } from './children.model.js'
import type { BabyEvent } from './events.js'

export const DEFAULT_CHILD_ID = 'default'
const MAX_CHILDREN = 10

/** Parses the stored `children` JSON list, keeping the default child synced with primary settings. */
export function parseChildren(raw: string | undefined, primary: ChildProfile): ChildProfile[] {
  const base: ChildProfile = { ...primary, id: DEFAULT_CHILD_ID }
  if (!raw) return [base]
  try {
    const parsed = ChildProfileSchema.array().safeParse(JSON.parse(raw))
    if (!parsed.success || parsed.data.length === 0) return [base]
    const others = parsed.data.filter((c) => c.id !== DEFAULT_CHILD_ID)
    return [base, ...others].slice(0, MAX_CHILDREN)
  } catch {
    return [base]
  }
}

export function activeChildProfile(children: readonly ChildProfile[], activeId: string): ChildProfile {
  return children.find((c) => c.id === activeId) ?? children[0]
}

export function eventsForChild(events: readonly BabyEvent[], childId: string): BabyEvent[] {
  return events.filter((e) => (e.childId ?? DEFAULT_CHILD_ID) === childId)
}

function childSlug(name: string, existing: readonly ChildProfile[]): string {
  const base =
    name
      .trim()
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .replaceAll(/^-+|-+$/g, '')
      .slice(0, 24) || 'child'
  const used = new Set(existing.map((c) => c.id))
  if (!used.has(base)) return base
  let n = 2
  while (used.has(`${base}-${n}`)) n++
  return `${base}-${n}`
}

export function addChildProfile(children: readonly ChildProfile[], input: NewChildInput): ChildProfile[] {
  const name = input.name.trim()
  if (!name) throw new Error('Enter a name for the child')
  if (children.length >= MAX_CHILDREN) throw new Error(`At most ${MAX_CHILDREN} children are supported`)
  const id = input.id?.trim() || childSlug(name, children)
  const created = ChildProfileSchema.parse({
    id,
    name,
    birth: input.birth ?? '',
    sex: input.sex ?? '',
  })
  return [...children, created]
}

export function updateChildProfile(
  children: readonly ChildProfile[],
  id: string,
  patch: Partial<Omit<ChildProfile, 'id'>>,
): ChildProfile[] {
  return children.map((c) => (c.id === id ? { ...c, ...patch } : c))
}

export function removeChildProfile(children: readonly ChildProfile[], id: string): ChildProfile[] {
  if (id === DEFAULT_CHILD_ID || children.length <= 1) return [...children]
  return children.filter((c) => c.id !== id)
}
