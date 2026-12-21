import { z } from 'zod'
import type { ChoiceGroup, ChoiceIcon, FeatureOn, TimelineFilter, UiChoice, UiChoiceDbRow, UiChoiceSeedRow } from './choices.model'
import { DEFAULT_UI_CHOICES, UI_CHOICE_RENAMES_V1, UI_CHOICE_RENAMES_V2, UI_CHOICES_V2, UI_CHOICES_V3, UI_CHOICES_V4, UI_CHOICES_V5, UI_CHOICES_V6 } from './choices.seed'
import { splitFeatures } from './featureList'
import { ALERT_HAPTICS, ALERT_VIBRATIONS } from './trackerSync.model'

const CHOICE_GROUPS = [
  'timelineFilter',
  'mapScale',
  'appearanceBackground',
  'appearanceShape',
  'appearanceLook',
  'diaperContents',
  'side',
  'analyticsRange',
  'logTab',
  'bottomNav',
  'themeSection',
  'alertVibration',
  'alertHaptic',
] as const satisfies readonly ChoiceGroup[]
const TIMELINE_FILTERS = ['all', 'sleep', 'feed', 'diaper', 'med', 'activity'] as const satisfies readonly TimelineFilter[]
/** The icon ids the UI maps; any other id in a row is dropped. */
export const CHOICE_ICONS = [
  'moon',
  'bottle',
  'diaper',
  'pill',
  'face',
  'breast',
  'pump',
  'ruler',
  'note',
  'clock',
  'list',
  'today',
  'spark',
] as const satisfies readonly ChoiceIcon[]
/** The filter that is always offered, whatever its row says. */
export const ALL_FILTER: TimelineFilter = 'all'
const FILTER_GROUP: ChoiceGroup = 'timelineFilter'
const MAP_HOUR_MIN = 0
const MAP_HOUR_MAX = 24
const WHOLE_NUMBER = /^\d+$/
const ENABLED = 1
const DISABLED = 0

/** Narrows a stored value to a Timeline filter. */
export const isTimelineFilter = (value: string): value is TimelineFilter => (TIMELINE_FILTERS as readonly string[]).includes(value)
const isChoiceIcon = (icon: string): icon is ChoiceIcon => (CHOICE_ICONS as readonly string[]).includes(icon)

function isMapHour(value: string): boolean {
  if (!WHOLE_NUMBER.test(value)) return false
  const hour = Number(value)
  return hour >= MAP_HOUR_MIN && hour <= MAP_HOUR_MAX
}

const oneOf = (allowed: readonly string[]) => (value: string) => allowed.includes(value)

const VALUE_RULES: Record<ChoiceGroup, (value: string) => boolean> = {
  timelineFilter: isTimelineFilter,
  mapScale: isMapHour,
  appearanceBackground: oneOf(['gingham', 'plain']),
  appearanceShape: oneOf(['sharp', 'soft', 'round']),
  appearanceLook: oneOf(['default', 'tint', 'solid', 'outline']),
  diaperContents: oneOf(['wet', 'dirty', 'both']),
  side: oneOf(['left', 'right', 'both']),
  analyticsRange: oneOf(['7', '30']),
  logTab: oneOf(['feed', 'breast', 'diaper', 'sleep', 'med', 'activity', 'pump', 'growth', 'vaccine', 'note', 'solids']),
  bottomNav: oneOf(['today', 'timeline', 'activity', 'calendar', 'agent']),
  themeSection: oneOf(['topbar', 'nap', 'composer', 'last', 'totals', 'advice', 'handoff', 'nav']),
  alertVibration: oneOf(ALERT_VIBRATIONS),
  alertHaptic: oneOf(ALERT_HAPTICS),
}

const UiChoiceRowSchema = z
  .object({
    grp: z.enum(CHOICE_GROUPS),
    value: z.string(),
    label: z.string().min(1),
    hint: z.string(),
    icon: z.string(),
    features: z.string(),
    sort: z.number().int(),
    enabled: z.union([z.literal(ENABLED), z.literal(DISABLED)]),
  })
  .refine((r) => VALUE_RULES[r.grp](r.value))

/** A stored row as a choice, or undefined when it is corrupt or its value does not fit its group. */
export function parseChoiceRow(row: UiChoiceDbRow): UiChoice | undefined {
  const parsed = UiChoiceRowSchema.safeParse(row)
  if (!parsed.success) return undefined
  const r = parsed.data
  return {
    group: r.grp,
    value: r.value,
    label: r.label,
    hint: r.hint,
    icon: isChoiceIcon(r.icon) ? r.icon : undefined,
    features: splitFeatures(r.features),
    sort: r.sort,
    enabled: r.enabled === ENABLED,
  }
}

const fromSeed = (row: UiChoiceSeedRow): UiChoice[] => {
  const choice = parseChoiceRow({ ...row, enabled: ENABLED })
  return choice ? [choice] : []
}
/** The seeded row with the label later rename seeds give it, so the fallback reads what a seeded phone stores. */
const withRenamedLabel = (row: UiChoiceSeedRow): UiChoiceSeedRow => {
  const rename = [...UI_CHOICE_RENAMES_V1, ...UI_CHOICE_RENAMES_V2].find((r) => r.grp === row.grp && r.value === row.value && r.from === row.label)
  return rename ? { ...row, label: rename.to } : row
}
const SEED_CHOICES: readonly UiChoice[] = [...DEFAULT_UI_CHOICES, ...UI_CHOICES_V2, ...UI_CHOICES_V3, ...UI_CHOICES_V4, ...UI_CHOICES_V5, ...UI_CHOICES_V6]
  .map(withRenamedLabel)
  .flatMap(fromSeed)

const isAlwaysShown = (c: UiChoice): boolean => c.group === FILTER_GROUP && c.value === ALL_FILTER
const featureAllows = (c: UiChoice, on: FeatureOn): boolean => isAlwaysShown(c) || c.features.length === 0 || c.features.some(on)

/** The 'all' filter from the seed, put back when its stored row is disabled or invalid. */
function withAllFilter(group: ChoiceGroup, rows: UiChoice[]): UiChoice[] {
  if (group !== FILTER_GROUP || rows.some(isAlwaysShown)) return rows
  const seedAll = SEED_CHOICES.filter(isAlwaysShown)
  return [...seedAll, ...rows].sort((a, b) => a.sort - b.sort)
}

/**
 * The choices to show for a group: its enabled valid rows, or the seed rows when it has none (decided before the
 * feature filter, written nowhere), with 'all' restored, then filtered by features (any-of; 'all' exempt).
 */
export function resolveChoices(group: ChoiceGroup, stored: readonly UiChoice[], on: FeatureOn): UiChoice[] {
  const enabled = stored.filter((c) => c.group === group && c.enabled)
  const base = enabled.length > 0 ? enabled : SEED_CHOICES.filter((c) => c.group === group)
  return withAllFilter(group, base)
    .filter((c) => featureAllows(c, on))
    .map((c) => ({ ...c, features: [...c.features] }))
}
