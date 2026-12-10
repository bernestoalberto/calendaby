import { expect, type Page, test } from '@playwright/test'

/** The narrowest phone the app supports, and root text sizes up to Android's largest (about 2x). */
const NARROW_WIDTH_PX = 320
const NARROW_HEIGHT_PX = 640
const DEFAULT_TEXT_SIZE = '100%'
const TEXT_SIZES = [DEFAULT_TEXT_SIZE, '130%', '150%', '200%'] as const
/** The tab that opens the Appointments screen. */
const VISITS_LABEL = 'Visits'
const TOUR_WAIT_MS = 3000
const APP_OPEN_WAIT_MS = 20_000

interface TabFit {
  label: string
  lines: number
  clipped: boolean
  offScreen: boolean
}

/** For every bottom-bar tab: the line count of its label, and whether it overflows its button or the screen. */
const measureTabs = (page: Page) =>
  page.getByRole('navigation', { name: 'Main' }).evaluate((nav): TabFit[] =>
    [...nav.querySelectorAll('button')].map((button) => {
      const text = [...button.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)
      const range = document.createRange()
      if (text) range.selectNodeContents(text)
      const box = button.getBoundingClientRect()
      return {
        label: text?.textContent ?? '',
        lines: new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size,
        clipped: button.scrollWidth > button.clientWidth,
        offScreen: box.left < 0 || box.right > document.documentElement.clientWidth,
      }
    }),
  )

for (const size of TEXT_SIZES) {
  test(`every bottom-bar tab fits the screen at ${NARROW_WIDTH_PX}px and ${size} text`, async ({ page }) => {
    await page.setViewportSize({ width: NARROW_WIDTH_PX, height: NARROW_HEIGHT_PX })
    await page.goto('/')
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: APP_OPEN_WAIT_MS })
    // Empty storage opens the What's new tour; dismiss it when it shows.
    await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)
    await page.addStyleTag({ content: `html { font-size: ${size} !important; }` })
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: VISITS_LABEL })).toBeVisible()

    const tabs = await measureTabs(page)
    expect(tabs.map((t) => t.label)).toContain(VISITS_LABEL)
    for (const t of tabs) expect({ label: t.label, clipped: t.clipped, offScreen: t.offScreen }).toEqual({ label: t.label, clipped: false, offScreen: false })
    // Wrapping is accepted at larger sizes; at the default size the Visits label stays on one line.
    if (size === DEFAULT_TEXT_SIZE) expect(tabs.find((t) => t.label === VISITS_LABEL)?.lines).toBe(1)
  })
}
