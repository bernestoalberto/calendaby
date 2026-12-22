import { expect, openProfile, test } from './fixtures'

const AGE_MONTHS = 5
/** Daytime, so no recorded night has the baby asleep, which blocks logging solids. */
const NOON = new Date(2026, 9, 29, 12, 0)
const NARROW_VIEWPORT = { width: 320, height: 640 }
const EVENTS_KEY = 'calendaby.events.v1'
const MS_PER_DAY = 86_400_000
const TIP_TITLE = 'Solids are coming up'
const EARLY_ADVICE = /About 6 months is recommended for solids/
const FIRST_FOOD = 'Mashed pear, two spoons'
const MEASURE = { id: 'm1', kind: 'measure', weightG: 6800, lengthMm: 640, headMm: 415, at: NOON.getTime() - MS_PER_DAY, loggedBy: 'Dad' }

/** Local yyyy-mm-dd of the test's date minus whole months. */
function birthDateMonthsAgo(months: number): string {
  const d = new Date(NOON)
  d.setMonth(d.getMonth() - months)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

test.use({ locale: 'en-US', viewport: NARROW_VIEWPORT })

test('the Today solids tip leads to the Solids tab and goes away once solids are logged', async ({ page }) => {
  await page.clock.setFixedTime(NOON)
  await page.addInitScript(
    ([key, data]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, data)
    },
    [EVENTS_KEY, JSON.stringify([MEASURE])],
  )
  await page.goto('/')
  await openProfile(page)
  await page.locator('input[type=date]').fill(birthDateMonthsAgo(AGE_MONTHS))
  const nav = page.getByRole('navigation', { name: 'Main' })
  await nav.getByRole('button', { name: 'Today' }).click()

  const card = page.getByLabel(TIP_TITLE, { exact: true })
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: /first taste/ }).click()

  await expect(page.getByRole('note').filter({ hasText: EARLY_ADVICE })).toBeVisible()
  await page.getByLabel('What did they try').fill(FIRST_FOOD)
  const save = page.getByRole('button', { name: 'Save Solids' })
  await expect(save).toBeEnabled()
  await save.click()

  await nav.getByRole('button', { name: 'Today' }).click()
  await expect(page.getByLabel(TIP_TITLE, { exact: true })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})
