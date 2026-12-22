import { networkInterfaces } from 'node:os'
import { expect, type Page, test } from './fixtures'

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

const openLog = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()

for (const screen of ['Today', 'Timeline', 'Activity', 'Visits', 'Agent']) {
  test(`${screen} opens`, async ({ page }) => {
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: screen }).click()
    await expect(page.getByRole('heading').first()).toBeVisible()
  })
}

test('Analytics opens from the Today totals card', async ({ page }) => {
  await page.getByRole('button', { name: 'Full stats' }).click()
  await expect(page.getByRole('heading', { name: 'Trends' })).toBeVisible()
})

test('Log opens from the top bar plus button, not the bottom bar', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' })
  await expect(nav.getByRole('button', { name: 'Log', exact: true })).toHaveCount(0)
  await expect(nav.getByRole('button')).toHaveText(['Today', 'Timeline', 'Activity', 'Visits', 'Agent'])
  const plus = page.getByRole('banner').getByRole('button', { name: 'Log', exact: true })
  await expect(plus).not.toHaveAttribute('aria-current', 'page')
  const box = await plus.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(48)
  expect(box?.height).toBeGreaterThanOrEqual(48)
  await plus.click()
  await expect(plus).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading').first()).toBeVisible()
})

test('profile opens', async ({ page }) => {
  await page.getByRole('button', { name: 'Baby profile' }).click()
  await expect(page.getByRole('heading').first()).toBeVisible()
})

test('agent answers a baby question', async ({ page }) => {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Agent' }).click()
  await page.getByLabel('Message').fill('How many wet diapers a day is normal?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.locator('.bubble.agent').last()).toContainText(/diaper/i, { timeout: 60_000 })
})

test('works across two open tabs sharing the database', async ({ page, context }) => {
  await openLog(page)
  await page.getByText('Diaper', { exact: true }).click()
  await page.getByRole('button', { name: 'Wet', exact: true }).click()
  await page.getByRole('button', { name: 'Save Diaper' }).click()

  const second = await context.newPage()
  second.on('pageerror', (e) => errors.push(e.message))
  second.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await second.goto('/')
  await second.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await expect(second.getByText(/diaper/i).first()).toBeVisible()
})

test('works over a plain http LAN address with a warning', async ({ page, baseURL }) => {
  const lan = Object.values(networkInterfaces())
    .flat()
    .find((i) => i?.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
  // Conditional, not a disabled test: a machine with no non-loopback IPv4 address (CI, offline laptop) has no LAN URL to open.
  test.skip(!lan, 'no LAN address')
  await page.goto(`http://${lan?.address}:${new URL(baseURL ?? '').port}`)
  await expect(page.locator('.warning')).toBeVisible()
  await openLog(page)
  await page.getByText('Diaper', { exact: true }).click()
  await page.getByRole('button', { name: 'Wet', exact: true }).click()
  await page.getByRole('button', { name: 'Save Diaper' }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await expect(page.getByText(/diaper/i).first()).toBeVisible()
})
