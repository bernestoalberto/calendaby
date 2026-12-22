import { expect, test, type Page } from './fixtures'

// A fixed evening, so "today" and "yesterday" do not depend on when this runs.
const NOW = new Date(2026, 10, 20, 18, 40)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.clock.setFixedTime(NOW)
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

async function open(page: Page, screen: 'Log' | 'Timeline') {
  const bar = screen === 'Log' ? page.getByRole('banner') : page.getByRole('navigation', { name: 'Main' })
  await bar.getByRole('button', { name: screen, exact: true }).click()
}

async function logTab(page: Page, tab: string) {
  await open(page, 'Log')
  await page.getByRole('tab', { name: tab, exact: true }).click()
}

const seed = (page: Page, events: object[]) => page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify(events))

/** Anything drawn past the right edge of the 400 px screen. */
const tooWide = (page: Page, root: string) =>
  page.locator(root).evaluate((el) => [...el.querySelectorAll('.when, .when *, .save-bar *')].filter((c) => c.getBoundingClientRect().right > window.innerWidth).map((c) => c.outerHTML.slice(0, 80)))

test('a picked time logs a diaper, Now resets it, and the edit sheet corrects it', async ({ page }) => {
  await page.goto('/')
  await logTab(page, 'Diaper')
  await page.getByRole('button', { name: 'Wet', exact: true }).click()
  const time = page.getByLabel('Time', { exact: true })
  const reset = page.getByRole('button', { name: 'Now for Time', exact: true })
  await expect(page.getByRole('button', { name: /min ago/ })).toHaveCount(0)
  await expect(reset).toHaveCount(0)
  await time.fill('18:00')
  await reset.click()
  // The reset button removes itself, so focus lands on the time it reset, not on the page.
  await expect(time).toBeFocused()
  await expect(time).toHaveValue('18:40')
  await expect(reset).toHaveCount(0)
  await time.fill('18:25')
  await expect(reset).toBeVisible()
  await page.screenshot({ path: 'test-results/when-log.png' })
  expect(await tooWide(page, 'body')).toEqual([])
  await page.getByRole('button', { name: 'Save Diaper' }).click()
  await expect(time).toHaveValue('18:40')
  await expect(reset).toHaveCount(0)

  await open(page, 'Timeline')
  await expect(page.locator('.event', { hasText: 'Wet' }).locator('time')).toHaveText(/(6|18):25/)
  await page.getByRole('button', { name: 'Edit Diaper' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByLabel('Time', { exact: true })).toHaveValue('18:25')
  await sheet.getByLabel('Time', { exact: true }).fill('09:10')
  await sheet.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.event', { hasText: 'Wet' }).locator('time')).toHaveText(/9:10/)
})

test('an unreadable time blocks Save instead of meaning now', async ({ page }) => {
  await page.goto('/')
  await logTab(page, 'Diaper')
  await page.getByRole('button', { name: 'Wet', exact: true }).click()
  await page.getByLabel('Time', { exact: true }).fill('')
  await expect(page.getByRole('alert')).toHaveText('Enter a valid time')
  await expect(page.getByRole('button', { name: 'Save Diaper' })).toBeDisabled()
})

test('an overnight sleep needs times only', async ({ page }) => {
  await page.goto('/')
  await logTab(page, 'Sleep')
  const save = page.getByRole('button', { name: 'Save Sleep' })
  await expect(save).toBeDisabled()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByLabel('Woke up', { exact: true }).fill('06:00')
  await page.getByLabel('Fell asleep', { exact: true }).fill('20:30')
  await expect(page.getByText('yesterday')).toBeVisible()
  await expect(page.getByText('9h 30m of sleep')).toBeVisible()
  await save.click()
  await open(page, 'Timeline')
  await expect(page.getByText(/Woke at 0?6:00/)).toBeVisible()
})

test('a picked time overrides the nursing stopwatch', async ({ page }) => {
  await page.goto('/')
  await logTab(page, 'Breastfeeding')
  await page.getByRole('button', { name: 'Start', exact: true }).first().click()
  await page.clock.setFixedTime(new Date(NOW.getTime() + 10 * 60_000))
  await page.getByRole('button', { name: 'Pause' }).click()
  const started = page.getByLabel('Started', { exact: true })
  await expect(started).toHaveValue('18:40')
  await started.fill('17:00')
  await page.getByRole('button', { name: 'Save Nursing' }).click()
  await open(page, 'Timeline')
  await expect(page.locator('.event', { hasText: 'Nursing' }).locator('time')).toHaveText(/(5|17):00/)
})

test('an edit that puts the wake-up before the sleep is refused', async ({ page }) => {
  await seed(page, [
    { id: 's1', kind: 'sleep', phase: 'start', at: at(20, 13), loggedBy: 'Dad' },
    { id: 's2', kind: 'sleep', phase: 'end', at: at(20, 14), loggedBy: 'Dad' },
  ])
  await page.goto('/')
  await open(page, 'Timeline')
  await page.getByRole('listitem').filter({ hasText: 'Nap' }).getByRole('button', { name: 'Edit this sleep' }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Woke up', { exact: true }).fill('12:00')
  await sheet.getByRole('button', { name: 'Save changes' }).click()
  await expect(sheet.getByRole('alert')).toHaveText('The wake-up has to be after falling asleep')
  await sheet.getByRole('button', { name: 'Another day for Woke up' }).click()
  await page.screenshot({ path: 'test-results/when-edit.png' })
  expect(await tooWide(page, '.sheet')).toEqual([])
})

test('the sleep sheet says when a picked time was yesterday', async ({ page }) => {
  // Mid-morning, so a sleep since last night is still under the long-sleep limit.
  await page.clock.setFixedTime(at(20, 10))
  await page.goto('/')
  await logTab(page, 'Sleep')
  await page.getByRole('button', { name: 'Fell asleep', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Or pick the time', { exact: true }).fill('23:00')
  await expect(sheet.getByRole('button', { name: /Save fell asleep yesterday at/ })).toBeEnabled()
  await page.screenshot({ path: 'test-results/when-sheet.png', animations: 'disabled' })
  expect(await tooWide(page, '.sheet')).toEqual([])
})
