import { z } from 'zod'
import { optionProblem, type ListId } from './options.js'
import { isTimeZone } from './timeZone.js'
import type { ListKey, SettingChangeDraft, SettingValueDraft, SharedKey, SharedListId } from './sharedSettings.model.js'
export type { ListKey, SharedListId } from './sharedSettings.model.js'

/** The original four shared keys; older apps that omit `keys` in syncSettings expect only these. */
export const LEGACY_SHARED_KEYS = ['baby', 'birth', 'tummyGoal', 'babySex'] as const

/** The quick-pick lists a household shares (colour swatches stay on the phone). */
export const SHARED_LIST_IDS = ['amountsOz', 'amountsMl', 'durations', 'activityMinutes', 'sleepAgo', 'meds', 'feedTags', 'diaperTags'] as const satisfies readonly ListId[]

const LIST_PREFIX = 'list.'
const LIST_KEYS = SHARED_LIST_IDS.map((id) => `${LIST_PREFIX}${id}` as const)

/** The settings every caregiver in a household sees. Everything else (theme, reminders) stays on the phone. */
export const SHARED_KEYS = [
  ...LEGACY_SHARED_KEYS,
  'dayStart',
  'nightStart',
  'wakeWindows',
  'napLength',
  'unit',
  'sleepGoalHours',
  'sleepGoalAuto',
  'timeZone',
  ...(LIST_KEYS as [ListKey, ...ListKey[]]),
] as const

export const DEFAULT_DAY_START = '07:00'
export const DEFAULT_NIGHT_START = '19:00'

/** Most items one shared list may hold. */
export const MAX_LIST_ITEMS = 100
/** Longest stored value for a list key (a JSON array); scalar keys keep their own tighter rules. */
const MAX_LIST_VALUE_LENGTH = 8000
const MAX_SCALAR_VALUE_LENGTH = 60
const SLEEP_GOAL_MIN_HOURS = 1
const SLEEP_GOAL_MAX_HOURS = 24

export function isSharedKey(key: string): key is SharedKey {
  return (SHARED_KEYS as readonly string[]).includes(key)
}

export function isListKey(key: string): key is ListKey {
  return (LIST_KEYS as readonly string[]).includes(key)
}

/** The list id behind a shared list key. */
export function listIdOf(key: ListKey): SharedListId {
  return key.slice(LIST_PREFIX.length) as SharedListId
}

const CLOCK = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

const intRange = (min: number, max: number) =>
  z.string().regex(/^[1-9]\d{1,2}$/).refine((s) => {
    const n = Number(s)
    return n >= min && n <= max
  })

const WakeSlot = z.union([z.literal(''), intRange(15, 720)])
const WakeWindows = z.union([
  z.literal(''),
  z.string().refine((s) => {
    const parts = s.split(',')
    return parts.length === 4 && parts.every((p) => WakeSlot.safeParse(p).success)
  }),
])
const NapLength = z.union([z.literal(''), intRange(10, 240)])
const SleepGoalHours = z.string().regex(/^\d{1,2}(\.\d{1,2})?$/).refine((s) => {
  const n = Number(s)
  return n >= SLEEP_GOAL_MIN_HOURS && n <= SLEEP_GOAL_MAX_HOURS
})

export const ScheduleInput = z.object({
  dayStart: CLOCK.optional(),
  nightStart: CLOCK.optional(),
  wakeWindows: WakeWindows.optional(),
  napLength: NapLength.optional(),
})

/** The items of a stored list value, or undefined when it is not a JSON array of strings. */
export function parseListValue(value: string): string[] | undefined {
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) && parsed.every((s) => typeof s === 'string') ? parsed : undefined
  } catch {
    return undefined
  }
}

function listRule(id: SharedListId): z.ZodType<string> {
  return z.string().refine((value) => {
    const items = parseListValue(value)
    return (
      items !== undefined &&
      items.length <= MAX_LIST_ITEMS &&
      new Set(items).size === items.length &&
      items.every((s) => optionProblem(id, s) === undefined)
    )
  })
}

const LIST_RULES = Object.fromEntries(SHARED_LIST_IDS.map((id) => [`${LIST_PREFIX}${id}`, listRule(id)])) as Record<ListKey, z.ZodType<string>>

const RULES: Record<SharedKey, z.ZodType<string>> = {
  baby: z.string().trim().min(1).max(40),
  birth: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  tummyGoal: z.string().regex(/^\d{1,3}$/),
  babySex: z.enum(['', 'girl', 'boy']),
  dayStart: CLOCK,
  nightStart: CLOCK,
  wakeWindows: WakeWindows,
  napLength: NapLength,
  unit: z.enum(['oz', 'ml']),
  sleepGoalHours: SleepGoalHours,
  sleepGoalAuto: z.enum(['on', 'off']),
  timeZone: z.string().refine(isTimeZone),
  ...LIST_RULES,
}

const Key = z.enum(SHARED_KEYS)

function valueProblem(key: SharedKey, value: string): boolean {
  const max = isListKey(key) ? MAX_LIST_VALUE_LENGTH : MAX_SCALAR_VALUE_LENGTH
  return value.length > max || !RULES[key].safeParse(value).success
}

/** True when `value` passes the canonical rule for a shared setting (also used for extra baby profiles). */
export function isValidSharedValue(key: SharedKey, value: string): boolean {
  return !valueProblem(key, value)
}

function check(s: SettingValueDraft, ctx: z.RefinementCtx) {
  if (valueProblem(s.key, s.value)) ctx.addIssue({ code: 'custom', message: `Not a valid ${s.key}`, path: ['value'] })
}

function checkChange(s: SettingChangeDraft, ctx: z.RefinementCtx) {
  check(s, ctx)
  if (isListKey(s.key) && s.base === undefined) ctx.addIssue({ code: 'custom', message: `${s.key} needs a base`, path: ['base'] })
  if (s.base !== undefined && valueProblem(s.key, s.base)) ctx.addIssue({ code: 'custom', message: `Not a valid ${s.key} base`, path: ['base'] })
}

const Value = z.string().max(MAX_LIST_VALUE_LENGTH)

export const SharedSetting = z.object({ key: Key, value: Value }).superRefine(check)
export type SharedSetting = z.infer<typeof SharedSetting>

/**
 * A phone's update. `onlyIfMissing` is for a phone that just joined: it fills gaps but never overrides the family's
 * values. `base` is the list the phone last had from the family, so the server can merge its edit (list keys only).
 */
export const SettingChange = z
  .object({ key: Key, value: Value, base: Value.optional(), onlyIfMissing: z.boolean() })
  .superRefine(checkChange)
export type SettingChange = z.infer<typeof SettingChange>
