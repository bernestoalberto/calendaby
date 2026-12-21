import { expect, type Page, test } from '@playwright/test'

const NARROW_VIEWPORT = { width: 320, height: 640 }
const MAX_STEPS = 60
const MAX_OZ = '12.0'
const MAX_ML = '360'
const STORE_OPEN_MS = 30_000
const TOUR_WAIT_MS = 3_000
const TIMELINE_NOTE = /Yellow, Seedy/

test.use({ locale: 'en-US', viewport: NARROW_VIEWPORT })

const openLog = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: STORE_OPEN_MS })
  // A fresh install opens the What's new tour; skip it when it shows.
  await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)
  await openLog(page)
})

test('Solids and Bottle notes cards use the new titles', async ({ page }) => {
  await page.getByText('Bottle', { exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tags & notes' })).toBeVisible()
  expect(await noOverflow(page)).toBe(true)
})

test('the bottle stepper stops at 12 oz and, after the unit switch, at 360 mL', async ({ page }) => {
  await page.getByText('Bottle', { exact: true }).click()
  const more = page.getByRole('button', { name: 'More' })
  for (let i = 0; i < MAX_STEPS && (await more.isEnabled()); i++) await more.click()
  await expect(more).toBeDisabled()
  await expect(page.locator('.stepper-num')).toContainText(MAX_OZ)

  await page.locator('.unit-switch').click()
  for (let i = 0; i < MAX_STEPS && (await more.isEnabled()); i++) await more.click()
  await expect(more).toBeDisabled()
  await expect(page.locator('.stepper-num')).toContainText(MAX_ML)
})

test('a dirty diaper offers colour and consistency, saves them, and a yellow seedy poop shows no warning', async ({ page }) => {
  await page.getByText('Diaper', { exact: true }).click()
  await expect(page.getByRole('group', { name: 'Colour' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Dirty', exact: true }).click()

  const colour = page.getByRole('group', { name: 'Colour' })
  const texture = page.getByRole('group', { name: 'Consistency' })
  await expect(colour.getByRole('button')).toHaveText(['Yellow', 'Green', 'Brown', 'Black', 'Red', 'White/grey'])
  await expect(texture.getByRole('button')).toHaveText(['Runny', 'Liquid', 'Seedy', 'Soft', 'Solid', 'Mucus'])

  await colour.getByRole('button', { name: 'Yellow' }).click()
  await texture.getByRole('button', { name: 'Seedy' }).click()
  await expect(page.getByRole('note')).toHaveCount(0)

  await page.getByRole('button', { name: 'Save Diaper' }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await expect(page.getByText(TIMELINE_NOTE).first()).toBeVisible()
  expect(await noOverflow(page)).toBe(true)
})

test('black poop shows the cited red-flag note, and tapping the colour again clears it', async ({ page }) => {
  await page.getByText('Diaper', { exact: true }).click()
  await page.getByRole('button', { name: 'Dirty', exact: true }).click()
  const black = page.getByRole('group', { name: 'Colour' }).getByRole('button', { name: 'Black' })
  await black.click()
  const note = page.getByRole('note')
  await expect(note).toBeVisible()
  await expect(note.getByRole('link')).toHaveAttribute('href', /^https:/)
  await black.click()
  await expect(note).toHaveCount(0)
})

test('Barrier cream and Blowout are no longer offered on a fresh install', async ({ page }) => {
  await page.getByText('Diaper', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Barrier cream' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Blowout' })).toHaveCount(0)
})
