import { expect, test, type Page } from '@playwright/test'

const TOUR_WAIT_MS = 3_000

const order = (page: Page) => page.locator('[data-card]').evaluateAll((els) => els.map((el) => el.getAttribute('data-card')))
const open = (page: Page) => page.getByRole('button', { name: 'Rearrange cards' }).click()
const done = (page: Page) => page.getByRole('button', { name: 'Done' }).click()

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('[data-card="sayIt"]')).toBeVisible()
  await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)
})

test('cards move with the keyboard, the order survives a reload, and reset restores it', async ({ page }) => {
  const before = await order(page)
  expect(before[0]).toBe('sayIt')

  await open(page)
  const down = page.getByRole('button', { name: 'Move Say-it box down' })
  await down.focus()
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await order(page))[1]).toBe('sayIt')
  await expect(down).toBeFocused()
  await done(page)

  await page.reload()
  await expect.poll(async () => (await order(page))[1]).toBe('sayIt')

  await open(page)
  await page.getByRole('button', { name: 'Reset order' }).click()
  await done(page)
  // Coming up is drawn once it has something to say, which can be after the first look.
  const shownAtFirst = (await order(page)).filter((id) => before.includes(id))
  expect(shownAtFirst).toEqual(before)
})

test('a card can be dragged by its handle, and Escape cancels', async ({ page }) => {
  await open(page)
  const before = await order(page)
  const handle = page.locator('li[data-card="sayIt"] .drag-handle')
  const target = (await page.locator(`li[data-card="${before[2]}"]`).boundingBox())!

  async function drag() {
    const from = (await handle.boundingBox())!
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
    await page.mouse.down()
    await page.mouse.move(from.x + from.width / 2, target.y + target.height - 4, { steps: 8 })
  }

  await drag()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  expect(await order(page)).toEqual(before)

  await drag()
  await page.mouse.up()
  await expect.poll(async () => (await order(page))[2]).toBe('sayIt')
})

test('Today does not scroll sideways on a narrow phone', async ({ page }) => {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0)
})
