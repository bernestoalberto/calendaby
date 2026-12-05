import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  BEGIN_MARKER,
  END_MARKER,
  INSTALLED_FILE,
  PATCHES,
  PRIVATE_LINE,
  REARM_BEGIN_MARKER,
  REARM_END_MARKER,
  REARM_FILE,
  REARM_PATCH,
  REARM_SLEEPY_LINE,
  patchFile,
  patchSource,
} from './patch-local-notifications.mjs'

/** The lines around the anchor in LocalNotificationManager.kt of @capacitor/local-notifications 8.3.1. */
const UNPATCHED_LINES = [
  '        mBuilder.setOnlyAlertOnce(true)',
  '        mBuilder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)',
  '        mBuilder.setOnlyAlertOnce(true)',
]
/** The lines around the repeat re-arm in TimedNotificationPublisher.kt of @capacitor/local-notifications 8.3.1. */
const REARM_LINES = [
  '            alarmManager.setExact(AlarmManager.RTC, trigger, pendingIntent)',
  '        } else {',
  '            alarmManager.set(AlarmManager.RTC, trigger, pendingIntent)',
  '        }',
]
const WAKING_CALL = 'alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, trigger, pendingIntent)'
const LF = '\n'
const CRLF = '\r\n'
const GRADLE_FILE = fileURLToPath(new URL('../android/app/build.gradle', import.meta.url))

const fixture = (eol: string) => UNPATCHED_LINES.join(eol) + eol
const rearmFixture = (eol: string) => REARM_LINES.join(eol) + eol

function tempCopy(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'patch-ln-')), 'Plugin.kt')
  writeFileSync(file, text)
  return file
}

describe('patch-local-notifications lock screen', () => {
  it('replaces the PRIVATE line with the marked block and keeps LF', () => {
    const { status, text } = patchSource(fixture(LF))
    expect(status).toBe('patched')
    expect(text).not.toContain(PRIVATE_LINE)
    expect(text).toContain(BEGIN_MARKER)
    expect(text).toContain(END_MARKER)
    expect(text).toContain('VISIBILITY_SECRET')
    expect(text).not.toContain('\r')
  })

  it('keeps CRLF line endings', () => {
    const { text } = patchSource(fixture(CRLF))
    expect(text.split(CRLF).length).toBe(text.split(LF).length)
    expect(text).toContain(`${BEGIN_MARKER}${CRLF}`)
  })

  it('leaves an already patched file unchanged on a second run', () => {
    const file = tempCopy(fixture(LF))
    expect(patchFile(file)).toBe('patched')
    const once = readFileSync(file, 'utf8')
    expect(patchFile(file)).toBe('already')
    expect(readFileSync(file, 'utf8')).toBe(once)
  })

  it('never writes over a partial patch', () => {
    const partial = `${UNPATCHED_LINES[0]}${LF}        ${BEGIN_MARKER}${LF}${UNPATCHED_LINES[1]}${LF}`
    const file = tempCopy(partial)
    expect(patchFile(file)).toBe('partial')
    expect(readFileSync(file, 'utf8')).toBe(partial)
  })

  it('reports a missing anchor without writing', () => {
    const other = `fun x() {}${LF}`
    const file = tempCopy(other)
    expect(patchFile(file)).toBe('missing')
    expect(readFileSync(file, 'utf8')).toBe(other)
  })

  it('the installed plugin carries the full patch', () => {
    const installed = readFileSync(INSTALLED_FILE, 'utf8')
    expect(installed).toContain(BEGIN_MARKER)
    expect(installed).toContain(END_MARKER)
    expect(installed).not.toContain(PRIVATE_LINE)
  })
})

describe('patch-local-notifications repeat re-arm wakes the phone', () => {
  it('swaps the RTC set call for a marked setAndAllowWhileIdle RTC_WAKEUP block and keeps LF', () => {
    const { status, text } = patchSource(rearmFixture(LF), REARM_PATCH)
    expect(status).toBe('patched')
    expect(text).not.toContain(REARM_SLEEPY_LINE)
    expect(text).toContain(`            ${REARM_BEGIN_MARKER}${LF}            ${WAKING_CALL}${LF}            ${REARM_END_MARKER}`)
    expect(text).toContain(REARM_LINES[0])
    expect(text).not.toContain('\r')
  })

  it('keeps CRLF line endings', () => {
    const { status, text } = patchSource(rearmFixture(CRLF), REARM_PATCH)
    expect(status).toBe('patched')
    expect(text.split(CRLF).length).toBe(text.split(LF).length)
    expect(text).toContain(`${REARM_BEGIN_MARKER}${CRLF}`)
  })

  it('leaves an already patched file unchanged on a second run', () => {
    const file = tempCopy(rearmFixture(CRLF))
    expect(patchFile(file, REARM_PATCH)).toBe('patched')
    const once = readFileSync(file, 'utf8')
    expect(patchFile(file, REARM_PATCH)).toBe('already')
    expect(readFileSync(file, 'utf8')).toBe(once)
  })

  it('never writes over a partial patch', () => {
    const partial = `${REARM_BEGIN_MARKER}${LF}${REARM_LINES[2]}${LF}`
    const file = tempCopy(partial)
    expect(patchFile(file, REARM_PATCH)).toBe('partial')
    expect(readFileSync(file, 'utf8')).toBe(partial)
  })

  it('reports a missing anchor without writing', () => {
    const file = tempCopy(fixture(LF))
    expect(patchFile(file, REARM_PATCH)).toBe('missing')
    expect(readFileSync(file, 'utf8')).toBe(fixture(LF))
  })

  it('runs both patches on install', () => {
    expect(PATCHES).toContain(REARM_PATCH)
    expect(PATCHES).toHaveLength(2)
  })

  it('the installed plugin carries the full re-arm patch', () => {
    const installed = readFileSync(REARM_FILE, 'utf8')
    expect(installed).toContain(REARM_BEGIN_MARKER)
    expect(installed).toContain(REARM_END_MARKER)
    expect(installed).toContain(WAKING_CALL)
    expect(installed).not.toContain(REARM_SLEEPY_LINE)
  })

  it('the Gradle guard refuses a build without the re-arm patch', () => {
    const gradle = readFileSync(GRADLE_FILE, 'utf8')
    expect(gradle).toContain(REARM_BEGIN_MARKER)
    expect(gradle).toContain(REARM_END_MARKER)
    expect(gradle).toContain(REARM_SLEEPY_LINE)
    expect(gradle).toContain('TimedNotificationPublisher.kt')
  })
})
