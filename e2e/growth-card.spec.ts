import { expect, test } from '@playwright/test'

const NOW = new Date(2026, 9, 29, 12, 0)
const BIRTH = '2026-07-29'
const SEX = 'girl'
const NARROW_VIEWPORT = { width: 320, height: 640 }
const EDGE_TOLERANCE_PX = 0.5
const TILE_COUNT = 3
const MEASURED_AT = new Date(2026, 9, 28, 9, 0).getTime()
const MEASURE = { id: 'm1', kind: 'measure', weightG: 6210, lengthMm: 620, headMm: 409, at: MEASURED_AT, loggedBy: 'Dad' }

test.use({ locale: 'en-US' })

test('every Growth tile stays inside the Today card at 320px', async ({ page }) => {
  await page.clock.setFixedTime(NOW)
  await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify([MEASURE]))
  await page.goto('/')
  await page.getByRole('button', { name: 'Baby profile' }).click()
  await page.locator('input[type=date]').fill(BIRTH)
  await page.getByLabel('Sex (for growth charts, optional)').selectOption(SEX)
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Today' }).click()
  await page.setViewportSize(NARROW_VIEWPORT)

  const card = page.getByLabel('Growth', { exact: true })
  const tiles = card.locator('ul.mini-tiles > li')
  await expect(tiles).toHaveCount(TILE_COUNT)
  await expect(card.getByText(/percentile/).first()).toBeVisible()
  const box = await card.boundingBox()
  expect(box).not.toBeNull()
  for (const tile of await tiles.all()) {
    expect(await tile.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    const b = await tile.boundingBox()
    expect(b).not.toBeNull()
    if (!b || !box) continue
    expect(b.x).toBeGreaterThanOrEqual(box.x - EDGE_TOLERANCE_PX)
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + EDGE_TOLERANCE_PX)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
