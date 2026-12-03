import { z } from 'zod'

/** The original four shared keys; older apps that omit `keys` in syncSettings expect only these. */
export const LEGACY_SHARED_KEYS = ['baby', 'birth', 'tummyGoal', 'babySex'] as const

/** The settings every caregiver in a household sees. Everything else (theme, units, reminders) stays on the phone. */
export const SHARED_KEYS = [...LEGACY_SHARED_KEYS, 'dayStart', 'nightStart', 'wakeWindows', 'napLength'] as const
type SharedKey = (typeof SHARED_KEYS)[number]

export const DEFAULT_DAY_START = '07:00'
export const DEFAULT_NIGHT_START = '19:00'

export function isSharedKey(key: string): key is SharedKey {
  return (SHARED_KEYS as readonly string[]).includes(key)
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

export const ScheduleInput = z.object({
  dayStart: CLOCK.optional(),
  nightStart: CLOCK.optional(),
  wakeWindows: WakeWindows.optional(),
  napLength: NapLength.optional(),
})

const RULES: Record<SharedKey, z.ZodType<string>> = {
  baby: z.string().trim().min(1).max(40),
  birth: z.union([z.literal(''), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]),
  tummyGoal: z.string().regex(/^\d{1,3}$/),
  babySex: z.enum(['', 'girl', 'boy']),
  dayStart: CLOCK,
  nightStart: CLOCK,
  wakeWindows: WakeWindows,
  napLength: NapLength,
}

const Key = z.enum(SHARED_KEYS)

function check(s: { key: SharedKey; value: string }, ctx: z.RefinementCtx) {
  if (!RULES[s.key].safeParse(s.value).success) ctx.addIssue({ code: 'custom', message: `Not a valid ${s.key}`, path: ['value'] })
}

export const SharedSetting = z.object({ key: Key, value: z.string().max(60) }).superRefine(check)
export type SharedSetting = z.infer<typeof SharedSetting>

/** A phone's update. `onlyIfMissing` is for a phone that just joined: it fills gaps but never overrides the family's values. */
export const SettingChange = z
  .object({ key: Key, value: z.string().max(60), onlyIfMissing: z.boolean() })
  .superRefine(check)
export type SettingChange = z.infer<typeof SettingChange>
