// Postinstall: makes @capacitor/local-notifications (pinned 8.3.1) honour the lock screen choice on Android.
// The plugin hardcodes VISIBILITY_PRIVATE; this swaps that one line for a block that reads extra.lockScreen.
// It never fails the install (Vercel and CI run npm ci without Android); the Gradle preBuild guard stops an unpatched APK.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const INSTALLED_FILE = fileURLToPath(
  new URL(
    '../node_modules/@capacitor/local-notifications/android/src/main/kotlin/com/capacitorjs/plugins/localnotifications/LocalNotificationManager.kt',
    import.meta.url,
  ),
)
export const PRIVATE_LINE = 'mBuilder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)'
export const BEGIN_MARKER = '// calendaby-lock-screen-patch begin'
export const END_MARKER = '// calendaby-lock-screen-patch end'
const PATCH_BODY = [
  'val mode = (localNotification.extra as? org.json.JSONObject)?.optString("lockScreen")',
  'mBuilder.setVisibility(if (mode == "show" || mode == "hide") NotificationCompat.VISIBILITY_PUBLIC else NotificationCompat.VISIBILITY_SECRET)',
]
const CRLF = '\r\n'
const LF = '\n'
const ANCHOR_PATTERN = /^([ \t]*)mBuilder\.setVisibility\(NotificationCompat\.VISIBILITY_PRIVATE\)[ \t]*$/m
const LOG_PREFIX = '[patch-local-notifications]'

/**
 * @param {string} source
 * @returns {{ status: 'patched' | 'already' | 'partial' | 'missing', text: string }}
 */
export function patchSource(source) {
  const hasBegin = source.includes(BEGIN_MARKER)
  const hasEnd = source.includes(END_MARKER)
  const hasPrivate = source.includes(PRIVATE_LINE)
  if (hasBegin && hasEnd && !hasPrivate) return { status: 'already', text: source }
  if (hasBegin || hasEnd) return { status: 'partial', text: source }
  const match = ANCHOR_PATTERN.exec(source)
  if (!match) return { status: 'missing', text: source }
  const eol = source.includes(CRLF) ? CRLF : LF
  const indent = match[1]
  const block = [BEGIN_MARKER, ...PATCH_BODY, END_MARKER].map((line) => indent + line).join(eol)
  return { status: 'patched', text: source.replace(ANCHOR_PATTERN, () => block) }
}

/**
 * Patches the file in place; writes only when the full patch can be applied.
 * @param {string} file
 */
export function patchFile(file) {
  const { status, text } = patchSource(readFileSync(file, 'utf8'))
  if (status === 'patched') writeFileSync(file, text)
  return status
}

function main() {
  let status
  try {
    status = patchFile(INSTALLED_FILE)
  } catch (err) {
    console.warn(`${LOG_PREFIX} could not read the plugin, skipped: ${err instanceof Error ? err.message : String(err)}`)
    return
  }
  if (status === 'missing' || status === 'partial') {
    console.warn(`${LOG_PREFIX} ${status} anchor in LocalNotificationManager.kt, not patched; Android builds will refuse to run until fixed.`)
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
