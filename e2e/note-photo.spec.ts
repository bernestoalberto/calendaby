import { expect, test } from '@playwright/test'

const STORE_OPEN_MS = 30_000
const TOUR_WAIT_MS = 3_000
// A 1 x 1 PNG, enough for the browser to decode and shrink.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

test.use({ locale: 'en-US', viewport: { width: 360, height: 700 } })

test('a note keeps its photo and the Timeline shows it', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: STORE_OPEN_MS })
  await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)
  await page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()
  await page.getByRole('tab', { name: 'Note', exact: true }).click()
  await page.getByLabel('Note', { exact: true }).fill('Rash on the left arm')
  await page.locator('input[type=file]').setInputFiles({ name: 'rash.png', mimeType: 'image/png', buffer: PNG })
  await expect(page.getByRole('img', { name: 'Photo attached to this note' })).toBeVisible()
  await page.getByRole('button', { name: /^Save/ }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await expect(page.getByText('Rash on the left arm')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Photo attached to this note' })).toBeVisible()
})
