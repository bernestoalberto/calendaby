import type { BabyEvent } from '../domain/events'
import type { TrackerColor, TrackerDef } from '../domain/trackerStore.model'
import type { TrackerDotStyle } from './trackerDot.model'

const LIGHT_TEXT = '#ffffff'
const DARK_TEXT = '#000000'
/**
 * WCAG relative luminance above which black gives more contrast than white; the better of the two is picked.
 * Picking the better of the two means the worst case, at the crossover, is about 4.58:1 (which is why the dark text is pure black: #1a1a1a would dip to about 4.2:1), so the WCAG AA 4.5:1 text
 * threshold holds for every colour; the seeded-palette test enforces it.
 */
const LUMINANCE_CROSSOVER = 0.179
const HEX_PATTERN = /^#([0-9a-f]{6})$/i
const SRGB_LINEAR_LIMIT = 0.04045
const SRGB_LINEAR_DIVISOR = 12.92
const SRGB_OFFSET = 0.055
const SRGB_SCALE = 1.055
const SRGB_GAMMA = 2.4
const CHANNEL_MAX = 255
const RED_WEIGHT = 0.2126
const GREEN_WEIGHT = 0.7152
const BLUE_WEIGHT = 0.0722
const HEX_RADIX = 16

const linear = (channel: number) => {
  const c = channel / CHANNEL_MAX
  return c <= SRGB_LINEAR_LIMIT ? c / SRGB_LINEAR_DIVISOR : ((c + SRGB_OFFSET) / SRGB_SCALE) ** SRGB_GAMMA
}

/** White or near-black text, whichever reads better on the given #rrggbb background; undefined for a malformed hex. */
export function readableTextColor(hex: string): string | undefined {
  const digits = HEX_PATTERN.exec(hex)?.[1]
  if (!digits) return undefined
  const [r, g, b] = [0, 2, 4].map((i) => linear(Number.parseInt(digits.slice(i, i + 2), HEX_RADIX)))
  const luminance = RED_WEIGHT * r + GREEN_WEIGHT * g + BLUE_WEIGHT * b
  return luminance > LUMINANCE_CROSSOVER ? DARK_TEXT : LIGHT_TEXT
}

/**
 * The dot of a custom tracker entry: icon and colour come from the tracker's current definition and the
 * tracker_color palette, falling back to the tracker's own colour when that is a raw #rrggbb hex (older rows). An unsynced tracker or any other unknown colour leaves the dot neutral.
 */
export function trackerDotStyle(event: BabyEvent, trackers: readonly TrackerDef[] | undefined, palette: readonly TrackerColor[] | undefined): TrackerDotStyle {
  if (event.kind !== 'activity' && event.kind !== 'track') return { icon: undefined }
  const id = event.kind === 'activity' ? event.type : event.trackerId
  const tracker = trackers?.find((t) => t.id === id)
  if (!tracker) return { icon: undefined }
  const background = palette?.find((c) => c.id === tracker.color)?.hex ?? (HEX_PATTERN.test(tracker.color) ? tracker.color : undefined)
  const color = background ? readableTextColor(background) : undefined
  return background && color ? { icon: tracker.icon, background, color } : { icon: tracker.icon }
}
