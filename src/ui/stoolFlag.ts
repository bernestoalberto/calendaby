import { screen, STOOL_COLOUR_FLAG_ID } from '../knowledge/red-flags'
import type { RedFlag } from '../knowledge/red-flags.model'
import type { LogForm } from './logDrafts.model'

/**
 * The cited call-the-pediatrician note for the poop just picked on the diaper form, or undefined. Only the stool flag
 * counts: other flags match words like "yellow" (jaundice, which is about skin), and yellow seedy poop is normal.
 */
export function stoolFlag(form: Pick<LogForm, 'stoolColor' | 'stoolTexture'>, ageWeeks: number | undefined, redFlags: readonly RedFlag[] | undefined) {
  const text = [form.stoolColor, form.stoolTexture].filter(Boolean).join(' ')
  if (!text) return undefined
  return screen(`${text} poop`, ageWeeks, redFlags ?? []).flags.find((f) => f.id === STOOL_COLOUR_FLAG_ID)
}
