// Postinstall: patches @capacitor/local-notifications (pinned 8.3.1) for Android.
// 1. LocalNotificationManager.kt hardcodes VISIBILITY_PRIVATE; the lock screen patch reads extra.lockScreen instead.
// 2. TimedNotificationPublisher.kt re-arms schedule.on repeats with set(RTC), which a dozing phone ignores;
//    the re-arm patch uses setAndAllowWhileIdle(RTC_WAKEUP) so repeating reminders still fire at night.
// It never fails the install (Vercel and CI run npm ci without Android); the Gradle preBuild guard stops an unpatched APK.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const PLUGIN_SOURCE_DIR = '../node_modules/@capacitor/local-notifications/android/src/main/kotlin/com/capacitorjs/plugins/localnotifications/'
const pluginFile = (name) => fileURLToPath(new URL(PLUGIN_SOURCE_DIR + name, import.meta.url))

export const INSTALLED_FILE = pluginFile('LocalNotificationManager.kt')
export const PRIVATE_LINE = 'mBuilder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)'
export const BEGIN_MARKER = '// calendaby-lock-screen-patch begin'
export const END_MARKER = '// calendaby-lock-screen-patch end'

export const REARM_FILE = pluginFile('TimedNotificationPublisher.kt')
export const REARM_SLEEPY_LINE = 'alarmManager.set(AlarmManager.RTC, trigger, pendingIntent)'
export const REARM_BEGIN_MARKER = '// calendaby-rearm-wake-patch begin'
export const REARM_END_MARKER = '// calendaby-rearm-wake-patch end'

const CRLF = '\r\n'
const LF = '\n'
const LOG_PREFIX = '[patch-local-notifications]'

/** @typedef {{ file: string, oldLine: string, anchor: RegExp, begin: string, end: string, body: string[] }} PluginPatch */

/** @type {PluginPatch} */
const LOCK_SCREEN_PATCH = {
  file: INSTALLED_FILE,
  oldLine: PRIVATE_LINE,
  anchor: /^([ \t]*)mBuilder\.setVisibility\(NotificationCompat\.VISIBILITY_PRIVATE\)[ \t]*$/m,
  begin: BEGIN_MARKER,
  end: END_MARKER,
  body: [
    'val mode = (localNotification.extra as? org.json.JSONObject)?.optString("lockScreen")',
    'mBuilder.setVisibility(if (mode == "show" || mode == "hide") NotificationCompat.VISIBILITY_PUBLIC else NotificationCompat.VISIBILITY_SECRET)',
  ],
}

/** @type {PluginPatch} */
export const REARM_PATCH = {
  file: REARM_FILE,
  oldLine: REARM_SLEEPY_LINE,
  anchor: /^([ \t]*)alarmManager\.set\(AlarmManager\.RTC, trigger, pendingIntent\)[ \t]*$/m,
  begin: REARM_BEGIN_MARKER,
  end: REARM_END_MARKER,
  body: ['alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent)'],
}

/** Every patch the postinstall applies, in order. */
export const PATCHES = [LOCK_SCREEN_PATCH, REARM_PATCH]

/**
 * @param {string} source
 * @param {PluginPatch} [patch]
 * @returns {{ status: 'patched' | 'already' | 'partial' | 'missing', text: string }}
 */
export function patchSource(source, patch = LOCK_SCREEN_PATCH) {
  const hasBegin = source.includes(patch.begin)
  const hasEnd = source.includes(patch.end)
  const hasOld = source.includes(patch.oldLine)
  if (hasBegin && hasEnd && !hasOld) return { status: 'already', text: source }
  if (hasBegin || hasEnd) return { status: 'partial', text: source }
  const match = patch.anchor.exec(source)
  if (!match) return { status: 'missing', text: source }
  const eol = source.includes(CRLF) ? CRLF : LF
  const indent = match[1]
  const block = [patch.begin, ...patch.body, patch.end].map((line) => indent + line).join(eol)
  return { status: 'patched', text: source.replace(patch.anchor, () => block) }
}

/**
 * Patches the file in place; writes only when the full patch can be applied.
 * @param {string} file
 * @param {PluginPatch} [patch]
 */
export function patchFile(file, patch = LOCK_SCREEN_PATCH) {
  const { status, text } = patchSource(readFileSync(file, 'utf8'), patch)
  if (status === 'patched') writeFileSync(file, text)
  return status
}

/** @param {PluginPatch} patch */
function applyInstalled(patch) {
  const name = patch.file.split(/[\\/]/).pop()
  let status
  try {
    status = patchFile(patch.file, patch)
  } catch (err) {
    console.warn(`${LOG_PREFIX} could not read ${name}, skipped: ${err instanceof Error ? err.message : String(err)}`)
    return
  }
  if (status === 'missing' || status === 'partial') {
    console.warn(`${LOG_PREFIX} ${status} anchor in ${name}, not patched; Android builds will refuse to run until fixed.`)
  }
}

function main() {
  PATCHES.forEach(applyInstalled)
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main()
