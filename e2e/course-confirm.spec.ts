import { expect, test } from '@playwright/test'

const NARROW_VIEWPORT = { width: 320, height: 640 }
const STORE_OPEN_MS = 30_000
const TOUR_WAIT_MS = 3_000
const SENTENCE = 'fed 120 ml and started amoxicillin 5 ml for 10 days twice a day with food'

test.use({ locale: 'en-US', viewport: NARROW_VIEWPORT })

test('a course said in one sentence starts only after the parent confirms it', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible({ timeout: STORE_OPEN_MS })
  await page.getByRole('button', { name: 'Skip all' }).click({ timeout: TOUR_WAIT_MS }).catch(() => undefined)

  const say = page.locator('[data-card="sayIt"]')
  const sheet = page.getByRole('dialog', { name: 'Start this course?' })
  const course = page.locator('[data-card="course"]')

  await say.getByRole('textbox').fill(SENTENCE)
  await say.getByRole('textbox').press('Enter')
  await expect(sheet).toContainText('10 days, 2 times a day, 5 ml each, with food')
  await sheet.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  await page.screenshot({ path: 'test-results/course-confirm.png' })
  await sheet.getByRole('button', { name: 'Not now' }).click()
  await expect(sheet).toBeHidden()
  await expect(course).toHaveCount(0)
  // The feed in the same sentence was logged whether or not the course starts.
  await expect(page.getByRole('article', { name: 'Last Feed' })).toContainText('4oz')

  await say.getByRole('textbox').fill('started amoxicillin for 10 days twice a day')
  await say.getByRole('textbox').press('Enter')
  await sheet.getByRole('button', { name: 'Not now' }).click()
  // Nothing else was in the sentence, so it is put back rather than lost.
  await expect(say.getByRole('textbox')).toHaveValue('started amoxicillin for 10 days twice a day')

  await say.getByRole('textbox').fill('started amoxicillin for 10 days twice a day')
  await say.getByRole('textbox').press('Enter')
  await sheet.getByRole('button', { name: 'Start and log dose 1' }).click()
  await expect(course).toContainText('Day 1 of 10')
})
