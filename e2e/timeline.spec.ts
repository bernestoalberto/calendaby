import { expect, test, type Page } from '@playwright/test'

// Friday 20 November 2026, evening; the past day picked is Wednesday 18 November.
const NOW = new Date(2026, 10, 20, 18, 40)
const PAST_DAY = '2026-11-18'
const PAST_DAY_TYPED = '11182026'
const TYPE_DELAY_MS = 50
const PAST_WEEKDAY = '3'
const LEADING_ZERO_TYPED = '01182025'
const LEADING_ZERO_DAY = '2025-01-18'
const NARROW_VIEWPORT = { width: 320, height: 640 }
const MAP_LABELS = ['12a', '6a', '12p', '6p', '12a']
const EDGE_TOLERANCE_PX = 0.5

test.use({ locale: 'en-US' })
const TODAY_WEEKDAY = '5'
const PAST_FEEDS = [new Date(2026, 10, 18, 8).getTime(), new Date(2026, 10, 18, 11).getTime()]

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.clock.setFixedTime(NOW)
  await page.addInitScript(
    (data) => localStorage.setItem('calendaby.events.v1', data),
    JSON.stringify(PAST_FEEDS.map((at, i) => ({ id: `f${i}`, kind: 'feed', method: 'bottle', amountMl: 90, at, loggedBy: 'Dad' }))),
  )
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

const picker = (page: Page) => page.getByLabel(/^Pick a day, showing/)
const root = (page: Page) => page.locator('[data-weekday]').first()

test('picking a past day shows its totals, weekday colour and a Today button', async ({ page }) => {
  await expect(root(page)).toHaveAttribute('data-weekday', TODAY_WEEKDAY)
  await expect(root(page).getByRole('button', { name: 'Today', exact: true })).toHaveCount(0)

  await picker(page).fill(PAST_DAY)

  await expect(picker(page)).toHaveAccessibleName(/Wednesday/)
  await expect(root(page)).toHaveAttribute('data-weekday', PAST_WEEKDAY)
  await expect(page.locator('.stat-row b').nth(3)).toHaveText(String(PAST_FEEDS.length))

  await root(page).getByRole('button', { name: 'Today', exact: true }).click()
  await expect(root(page)).toHaveAttribute('data-weekday', TODAY_WEEKDAY)
})

test('typing a date with the keyboard keeps the half-typed year and lands on that day', async ({ page }) => {
  await picker(page).focus()
  // en-US segments: month, day, then a year typed digit by digit (0002, 0020, 0202, 2026).
  await page.keyboard.type(PAST_DAY_TYPED, { delay: TYPE_DELAY_MS })
  await expect(picker(page)).toHaveValue(PAST_DAY)
  await expect(root(page)).toHaveAttribute('data-weekday', PAST_WEEKDAY)
})

test('typing a date whose month starts with 0 keeps the pending digit', async ({ page }) => {
  await picker(page).focus()
  // Chrome reports '' while the leading 0 waits for its second digit; the draft must survive that.
  await page.keyboard.type(LEADING_ZERO_TYPED, { delay: TYPE_DELAY_MS })
  await expect(picker(page)).toHaveValue(LEADING_ZERO_DAY)
})

test('the Today button hands focus to the day picker', async ({ page }) => {
  await picker(page).fill(PAST_DAY)
  await root(page).getByRole('button', { name: 'Today', exact: true }).click()
  await expect(picker(page)).toBeFocused()
})

test('a future day is clamped to today', async ({ page }) => {
  await expect(picker(page)).toHaveAttribute('max', '2026-11-20')
  await picker(page).fill('2026-12-25')
  await expect(root(page)).toHaveAttribute('data-weekday', TODAY_WEEKDAY)
  await expect(root(page).getByRole('button', { name: 'Today', exact: true })).toHaveCount(0)
  await expect(picker(page)).toHaveValue('2026-11-20')
})

test('the five map labels show inside the map at 320px', async ({ page }) => {
  await page.setViewportSize(NARROW_VIEWPORT)
  const scale = page.locator('.map-scale')
  const labels = scale.locator('span')
  await expect(labels).toHaveText(MAP_LABELS)
  const box = await scale.boundingBox()
  expect(box).not.toBeNull()
  for (const label of await labels.all()) {
    const b = await label.boundingBox()
    expect(b).not.toBeNull()
    if (!b || !box) continue
    expect(b.x).toBeGreaterThanOrEqual(box.x - EDGE_TOLERANCE_PX)
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + EDGE_TOLERANCE_PX)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('clearing the picker shows the displayed day again once it loses focus', async ({ page }) => {
  await picker(page).fill(PAST_DAY)
  await picker(page).fill('')
  await picker(page).blur()
  await expect(picker(page)).toHaveValue(PAST_DAY)
})
