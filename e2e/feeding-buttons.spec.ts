import { expect, openProfile, test, type Page } from './fixtures'

const NOW = new Date(2026, 10, 20, 12, 0)
const at = (hour: number) => new Date(2026, 10, 20, hour, 0).getTime()
const NURSED = { id: 'n1', kind: 'feed', method: 'breast', side: 'left', durationMin: 12, loggedBy: 'Dad' }

const seed = (page: Page, events: object[]) => page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify(events))
const nav = (page: Page) => page.getByRole('navigation', { name: 'Main' })
const openLog = (page: Page) => page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()
const lastFeed = (page: Page) => page.getByRole('article', { name: 'Last Feed' })
const logTab = (page: Page, name: string) => page.getByRole('tablist', { name: 'What to log' }).getByRole('tab', { name })

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(NOW)
})

test('after nursing, Log and Last Feed lead with it; with Nursing off the buttons go', async ({ page }) => {
  await seed(page, [{ ...NURSED, at: at(10) }])
  await page.goto('/')
  await expect(lastFeed(page).getByRole('button', { name: /^(Bottle|Breast)$/ })).toHaveText(['Breast', 'Bottle'])
  await openLog(page)
  await expect(logTab(page, 'Breastfeeding')).toHaveAttribute('aria-selected', 'true')

  await openProfile(page)
  await page.getByRole('switch', { name: /^Nursing/ }).click()
  await nav(page).getByRole('button', { name: 'Today' }).click()
  await expect(lastFeed(page).getByRole('button', { name: 'Breast', exact: true })).toHaveCount(0)
  await openLog(page)
  await expect(logTab(page, 'Breastfeeding')).toBeVisible()
  await logTab(page, 'Breastfeeding').click()
  await expect(page.getByRole('heading', { name: 'Pumping' })).toBeVisible()
  await expect(page.getByRole('tablist', { name: 'Nursing or pumping' })).toHaveCount(0)
})

test('after a pump the Breastfeeding tab opens on Pumping, and Log still starts on the feed', async ({ page }) => {
  await seed(page, [{ id: 'p1', kind: 'pump', at: at(11), amountMl: 90, loggedBy: 'Dad' }])
  await page.goto('/')
  await openLog(page)
  await expect(logTab(page, 'Bottle')).toHaveAttribute('aria-selected', 'true')
  await logTab(page, 'Breastfeeding').click()
  await expect(page.getByRole('heading', { name: 'Pumping' })).toBeVisible()
})
