import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BEGIN_MARKER, END_MARKER, INSTALLED_FILE, PRIVATE_LINE, patchFile, patchSource } from './patch-local-notifications.mjs'

/** The lines around the anchor in LocalNotificationManager.kt of @capacitor/local-notifications 8.3.1. */
const UNPATCHED_LINES = [
  '        mBuilder.setOnlyAlertOnce(true)',
  '        mBuilder.setVisibility(NotificationCompat.VISIBILITY_PRIVATE)',
  '        mBuilder.setOnlyAlertOnce(true)',
]
const LF = '\n'
const CRLF = '\r\n'

const fixture = (eol: string) => UNPATCHED_LINES.join(eol) + eol

function tempCopy(text: string): string {
  const file = join(mkdtempSync(join(tmpdir(), 'patch-ln-')), 'LocalNotificationManager.kt')
  writeFileSync(file, text)
  return file
}

describe('patch-local-notifications', () => {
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
