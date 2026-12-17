import { expect, type Page, test } from '@playwright/test'

/** Folded outer screen, unfolded inner screen, phone in landscape, and a tablet. */
const SCREENS = [
  { name: 'folded phone', width: 360, height: 800, rail: false },
  { name: 'unfolded foldable', width: 884, height: 1000, rail: true },
  { name: 'landscape phone', width: 915, height: 412, rail: true },
  { name: 'tablet', width: 1280, height: 800, rail: true },
] as const
const APP_OPEN_WAIT_MS = 90_000
const TOUR_WAIT_MS = 3000

const openApp = async (page: Page) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: APP_OPEN_WAIT_MS })
  await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)
}

for (const screen of SCREENS) {
  test(`fills the ${screen.name} screen with the nav as a ${screen.rail ? 'side rail' : 'bottom bar'}`, async ({ page }) => {
    await page.setViewportSize({ width: screen.width, height: screen.height })
    await openApp(page)
    const nav = await page.getByRole('navigation', { name: 'Main' }).boundingBox()
    const main = await page.locator('main').boundingBox()
    expect(nav).not.toBeNull()
    expect(main).not.toBeNull()
    if (!nav || !main) return
    if (screen.rail) {
      expect(nav.x).toBe(0)
      expect(nav.height).toBe(screen.height)
      expect(main.x).toBeGreaterThanOrEqual(nav.width)
    } else {
      expect(nav.width).toBe(screen.width)
      expect(nav.y + nav.height).toBe(screen.height)
    }
    const overflows = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    expect(overflows).toBe(false)
  })
}

test('keeps the open screen when the foldable is folded and unfolded', async ({ page }) => {
  await page.setViewportSize({ width: 884, height: 1000 })
  await openApp(page)
  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.getByRole('button', { name: 'Timeline' }).click()
  await page.setViewportSize({ width: 360, height: 800 })
  await expect(nav.getByRole('button', { name: 'Timeline' })).toHaveAttribute('aria-current', 'true')
  await page.setViewportSize({ width: 884, height: 1000 })
  await expect(nav.getByRole('button', { name: 'Timeline' })).toHaveAttribute('aria-current', 'true')
})
