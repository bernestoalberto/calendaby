import { APP_BASE_URL } from '../domain/appUrl'
import { featureFlags, type FeatureRow } from '../domain/features'
import type { ClipboardWrite } from './geminiGuide.model'

export const GEMINI_ID = 'gemini'
export const GEMINI_ADDRESS = `${APP_BASE_URL}/api/mcp`
export const COPIED_MESSAGE = 'Copied'
export const COPY_FAILED_MESSAGE = 'Copy failed'

export const GEMINI_EXAMPLES: readonly string[] = ['she drank 4 ounces', 'wet diaper', 'when did she last eat?', 'undo']

/** The guide needs an account to connect to, and the parent can hide it under Features. */
export function geminiVisible(signedIn: boolean | undefined, features: FeatureRow[]): boolean {
  return signedIn === true && featureFlags(features)(GEMINI_ID)
}

const writeToClipboard: ClipboardWrite = (text) => navigator.clipboard.writeText(text)

/** Returns the message to show; a refused or missing clipboard is reported, and the address stays selectable. */
export async function copyGeminiAddress(write: ClipboardWrite = writeToClipboard): Promise<string> {
  try {
    await write(GEMINI_ADDRESS)
    return COPIED_MESSAGE
  } catch {
    return COPY_FAILED_MESSAGE
  }
}
