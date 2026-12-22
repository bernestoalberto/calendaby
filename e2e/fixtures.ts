import { expect, test as base, type Page } from '@playwright/test'

export * from '@playwright/test'

/** Every test starts on a fresh install, which opens the "What's new" tour over the page: close it whenever it appears. */
export const test = base.extend({
  page: async ({ page }, run) => {
    const skip = page.getByRole('button', { name: 'Skip all' })
    await page.addLocatorHandler(skip, () => skip.click())
    await run(page)
  },
})

/** Opens Profile with every section unfolded; they start collapsed, which hides their fields. */
export async function openProfile(page: Page) {
  await page.getByRole('button', { name: 'Baby profile' }).click()
  await page.getByRole('button', { name: 'Expand all' }).click()
}

const BEFORE_ANY_TEST_DATE = new Date(2020, 0, 1, 12, 0)

/**
 * Turns "Record night sleep for me" off before the app has recorded any night near `now`, for tests that need the
 * sleep log to hold only what they put in it. Leaves the clock at `now`.
 */
export async function withoutAutoNight(page: Page, now: Date) {
  await page.clock.setFixedTime(BEFORE_ANY_TEST_DATE)
  await page.goto('/')
  await openProfile(page)
  const auto = page.getByRole('checkbox', { name: /Record night sleep for me/ })
  await auto.uncheck()
  await expect(auto).not.toBeChecked()
  await page.clock.setFixedTime(now)
}
