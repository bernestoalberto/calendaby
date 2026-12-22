import { expect, test, type Page } from '@playwright/test'

// A fixed day, so "ago" badges and the quiet-stretch reminder do not depend on when this runs.
const at = (hour: number, minute = 0) => new Date(2026, 10, 20, hour, minute).getTime()
const MORNING = at(10)
/** Late enough after the last log for the "nothing logged" reminder. */
const AFTERNOON = at(17)

const EVENTS = [
  { id: 's1', kind: 'sleep', phase: 'start', at: at(6), loggedBy: 'Dad' },
  { id: 's2', kind: 'sleep', phase: 'end', at: at(8, 10), loggedBy: 'Dad' },
  { id: 'f1', kind: 'feed', method: 'bottle', milk: 'formula', amountMl: 120, at: at(8, 30), loggedBy: 'Dad' },
  { id: 'd1', kind: 'diaper', contents: 'both', at: at(8, 45), loggedBy: 'Dad' },
  // A long name, which has to stay inside a half-width card.
  { id: 'm1', kind: 'med', name: 'gripe water', at: at(9), loggedBy: 'Dad' },
]

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify(EVENTS))
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

async function openToday(page: Page, now = MORNING) {
  await page.clock.setFixedTime(now)
  await page.goto('/')
  await expect(page.getByRole('article', { name: 'Last Feed' })).toBeVisible()
}

const backToToday = (page: Page) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Today' }).click()

/** Presses a button on a Today card. */
const press = (page: Page, card: string, button: string) => page.getByRole('article', { name: card, exact: true }).getByRole('button', { name: button, exact: true }).click()

async function expectLogger(page: Page, tab: string) {
  await expect(page.getByRole('tab', { name: tab, exact: true })).toHaveAttribute('aria-selected', 'true')
  await backToToday(page)
}

/** Anything drawn outside its card, any card outside the screen, and any card button under 48 px. */
const misfits = (page: Page) =>
  page.locator('.today-card').evaluateAll((cards) =>
    cards.flatMap((card) => {
      const box = card.getBoundingClientRect()
      const name = card.querySelector('.card-title')?.textContent ?? ''
      const outside = [...card.querySelectorAll('.card-top *, .card-action, strong, p')]
        .filter((el) => {
          const own = el.getBoundingClientRect()
          return own.width > 0 && (own.right > box.right + 0.5 || own.left < box.left - 0.5)
        })
        .map((el) => `${name}: ${el.textContent} sticks out`)
      const short = [...card.querySelectorAll('.card-action')].filter((b) => b.getBoundingClientRect().height < 48).map((b) => `${name}: ${b.textContent} is short`)
      const offScreen = box.right > window.innerWidth + 0.5 || box.left < 0 ? [`${name} is off the screen`] : []
      return [...outside, ...short, ...offScreen]
    }),
  )

test('there is no quick row, and the cards log in its place', async ({ page }) => {
  await openToday(page)
  await expect(page.getByRole('toolbar', { name: 'Quick log' })).toHaveCount(0)

  await press(page, 'Last Feed', 'Bottle')
  await expectLogger(page, 'Bottle')
  await press(page, 'Last Feed', 'Breast')
  await expectLogger(page, 'Breastfeeding')
  await press(page, 'Last Diaper', 'Log diaper')
  await expectLogger(page, 'Diaper')
  // Last Medicine left Today (todayCards-v2); medicine is still logged from the Log screen.
  await expect(page.getByRole('article', { name: 'Last Medicine' })).toHaveCount(0)
  await page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()
  await page.getByRole('tab', { name: 'Meds & Health', exact: true }).click()
  await expectLogger(page, 'Meds & Health')

  await press(page, 'Sleep', 'Sleep')
  const sheet = page.getByRole('dialog', { name: 'Baby fell asleep' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toBeHidden()
})

test('a wake the parent logged wins over the automatic one', async ({ page }) => {
  const autoWake = { id: 'auto-night-end-default-2026-11-19', kind: 'sleep', phase: 'end', at: at(7), note: 'Automatic night sleep', loggedBy: 'Auto' }
  await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify([...EVENTS, autoWake]))
  await openToday(page)
  await expect(page.getByRole('article', { name: 'Sleep', exact: true })).toContainText('6:00 AM – 8:10 AM')
  await expect(page.getByRole('alert', { name: 'Sleep log needs a look' })).toHaveCount(0)
})

test('the Sleep card turns into Wake once the baby is asleep', async ({ page }) => {
  await openToday(page)
  await press(page, 'Sleep', 'Sleep')
  await page.getByRole('dialog').getByRole('button', { name: 'Just now' }).click()
  await expect(page.locator('.next-nap')).toHaveCount(0)
  await press(page, 'Sleep', 'Wake')
  await expect(page.getByRole('dialog', { name: 'Baby woke up' })).toBeVisible()
})

test('the reminder card logs a feed, a diaper or a quiet note', async ({ page }) => {
  await openToday(page, AFTERNOON)
  const reminder = page.locator('[data-card="logGap"]')
  for (const [button, tab] of [
    ['Log a feed', 'Bottle'],
    ['Log a diaper', 'Diaper'],
    ['All quiet', 'Note'],
  ]) {
    await reminder.getByRole('button', { name: button }).click()
    await expectLogger(page, tab)
  }
})

/** Four naps yesterday give three wake windows, enough for the forecast to predict a time. */
const LEARNED_SLEEPS = [7, 9, 11, 13].flatMap((hour, i) => [
  { id: `ls${i}`, kind: 'sleep', phase: 'start', at: at(hour) - 86_400_000, loggedBy: 'Dad' },
  { id: `le${i}`, kind: 'sleep', phase: 'end', at: at(hour, 40) - 86_400_000, loggedBy: 'Dad' },
])
/** Awake before the automatic night wake is due (8:00), and still inside the learned 80 minute window at 9:00. */
const WOKE_IN_TIME = EVENTS.map((e) => (e.id === 's2' ? { ...e, at: at(7, 50) } : e))
const BEFORE_NAP = at(9)

for (const width of [360, 320]) {
  test(`the Sleep card holds the predicted nap at full width on ${width} px`, async ({ page }) => {
    await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify([...LEARNED_SLEEPS, ...WOKE_IN_TIME]))
    await page.setViewportSize({ width, height: 800 })
    await openToday(page, BEFORE_NAP)
    const sleep = page.getByRole('article', { name: 'Sleep', exact: true })
    await expect(sleep.getByText('10 min left')).toBeVisible()
    expect((await sleep.boundingBox())?.width).toBeGreaterThan(width / 2)
    expect(await misfits(page)).toEqual([])
    await sleep.scrollIntoViewIfNeeded()
    await page.screenshot({ path: `test-results/sleep-card-${width}.png` })
  })
}

for (const width of [400, 320]) {
  test(`every card fits a ${width} px screen`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await openToday(page, AFTERNOON)
    expect(await misfits(page)).toEqual([])
    if (width !== 400) return
    // The install screenshots only show the top of Today, so the whole page is kept here to look at.
    // The bar is fixed, so in a full-page picture it would cover whatever card sits mid-page.
    const style = '.nav { visibility: hidden }'
    await page.screenshot({ path: 'test-results/today-cards-light.png', fullPage: true, style })
    await page.screenshot({ path: 'test-results/today-cards-screen.png' })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.screenshot({ path: 'test-results/today-cards-night.png', fullPage: true, style })
  })
}
