import { expect, test, type Page } from '@playwright/test'

const NARROW_VIEWPORT = { width: 320, height: 640 }
const WIDE_VIEWPORT = { width: 760, height: 900 }
const MIN_TAP_PX = 24
const MIN_BOX_SHARE = 0.7
const FIRST_LOAD_MS = 60_000
const SEEDED_EVENT = { id: 'd1', kind: 'diaper', type: 'wet', at: Date.now() - 60_000, loggedBy: 'Dad' }
const FIRST_TEXT = 'Ask about the rash on her cheek.'
const EDITED_TEXT = 'Ask about the rash and the 4 month shots.'
const SCREENSHOT_PATH = process.env.VISIT_NOTES_SCREENSHOT
const WIDE_SCREENSHOT_PATH = process.env.VISIT_NOTES_WIDE_SCREENSHOT

test.use({ locale: 'en-US', viewport: NARROW_VIEWPORT })
test.setTimeout(FIRST_LOAD_MS * 2)

/** Opens the Visits screen with one seeded event and starts a new note. */
async function openNewNote(page: Page) {
  await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify([SEEDED_EVENT]))
  const skipAll = page.getByRole('button', { name: 'Skip all' })
  await page.addLocatorHandler(skipAll, () => skipAll.click())
  await page.goto('/', { timeout: FIRST_LOAD_MS })
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Visits' }).click({ timeout: FIRST_LOAD_MS })
  const card = page.locator('[data-tour="visit-notes"]')
  await card.getByRole('button', { name: 'Add note' }).click()
  return card
}

/** The note box fills most of the card instead of sitting at the browser default width. */
async function expectBoxFillsCard(page: Page) {
  const card = page.locator('[data-tour="visit-notes"]')
  const cardBox = await card.boundingBox()
  const textBox = await card.getByRole('textbox').boundingBox()
  expect(cardBox).not.toBeNull()
  expect(textBox).not.toBeNull()
  expect(textBox?.width ?? 0).toBeGreaterThanOrEqual((cardBox?.width ?? 0) * MIN_BOX_SHARE)
}

test('a parent adds and edits a visit note at 320px', async ({ page }) => {
  const card = await openNewNote(page)
  const box = card.getByRole('textbox')
  await box.fill(FIRST_TEXT)
  await expectBoxFillsCard(page)

  for (const control of [box, card.getByRole('button', { name: 'Save note' }), card.getByRole('button', { name: 'Cancel' })]) {
    const b = await control.boundingBox()
    expect(b).not.toBeNull()
    expect(b?.height ?? 0).toBeGreaterThanOrEqual(MIN_TAP_PX)
    expect((b?.x ?? 0) + (b?.width ?? 0)).toBeLessThanOrEqual(NARROW_VIEWPORT.width)
  }
  if (SCREENSHOT_PATH) await page.screenshot({ path: SCREENSHOT_PATH, fullPage: true })

  await card.getByRole('button', { name: 'Save note' }).click()
  await expect(card.getByText(FIRST_TEXT)).toBeVisible()

  await card.getByRole('button', { name: /^Edit note/ }).click()
  await card.getByRole('textbox').fill(EDITED_TEXT)
  await card.getByRole('button', { name: 'Save note' }).click()
  await expect(card.getByText(EDITED_TEXT)).toBeVisible()
  await expect(card.getByText(FIRST_TEXT)).toHaveCount(0)

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test.describe('wide screen', () => {
  test.use({ viewport: WIDE_VIEWPORT })

  test('the visit note box fills the card at 760px', async ({ page }) => {
    await openNewNote(page)
    await expectBoxFillsCard(page)
    if (WIDE_SCREENSHOT_PATH) await page.screenshot({ path: WIDE_SCREENSHOT_PATH, fullPage: true })
  })
})
