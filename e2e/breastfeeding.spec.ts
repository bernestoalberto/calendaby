import { expect, test } from '@playwright/test'

const NARROW_VIEWPORT = { width: 320, height: 640 }
const STORE_OPEN_MS = 30_000
const TOUR_WAIT_MS = 3_000

test.use({ locale: 'en-US', viewport: NARROW_VIEWPORT })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: STORE_OPEN_MS })
  await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)
  await page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()
})

test('Breastfeeding holds nursing and pumping, and fits a 320 px screen', async ({ page }) => {
  await expect(page.getByRole('tab', { name: 'Pump', exact: true })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Breastfeeding', exact: true }).click()
  await page.getByText('Enter manually').click()
  await page.getByLabel('Left minutes').fill('10')
  await page.getByLabel('Right minutes').fill('8')

  await page.getByRole('tab', { name: 'Pumping', exact: true }).click()
  await expect(page.getByText('PUMPING', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByLabel('Minutes (optional)')).toHaveValue('1')
  await page.getByRole('tab', { name: 'Nursing', exact: true }).click()
  await expect(page.getByText('Enter manually')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
