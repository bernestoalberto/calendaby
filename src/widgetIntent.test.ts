import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Wiring check only: it reads the Java source and does not run Android.
const java = readFileSync(
  new URL('../android/app/src/main/java/com/eabonet/calendaby/MainActivity.java', import.meta.url),
  'utf8',
)

describe('MainActivity.onCreate widget replay guard', () => {
  const from = java.indexOf('void onCreate(')
  const onCreate = java.slice(from, java.indexOf('void onNewIntent(', from))
  const superAt = onCreate.indexOf('super.onCreate(')

  // super.onCreate delivers the launch intent to onNewIntent, so the extra must be stripped first.
  it.each([
    ['removes the widget extra', 'removeExtra(CalendabyWidgetProvider.EXTRA_ACTION)'],
    ['checks for a recreated activity', 'savedInstanceState != null'],
    ['checks for a launch from recents', 'Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY'],
  ])('%s before super.onCreate', (_name, code) => {
    const at = onCreate.indexOf(code)
    expect(at).toBeGreaterThanOrEqual(0)
    expect(at).toBeLessThan(superAt)
  })
})
