import { expect, openProfile, test, withoutAutoNight, type Page } from './fixtures'

// The same fixed evening as when.spec.ts.
const NOW = new Date(2026, 10, 20, 18, 40)

const errors: string[] = []

test.beforeEach(async ({ page }) => {
  errors.length = 0
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.clock.setFixedTime(NOW)
})

test.afterEach(() => {
  expect(errors).toEqual([])
})

/** Reopens the one sleep on the Timeline, so the times read are the saved ones. */
async function expectSavedSleep(page: Page, times: Record<string, string>) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await page.getByRole('button', { name: 'Edit this sleep' }).click()
  const sheet = page.getByRole('dialog')
  for (const [label, value] of Object.entries(times)) await expect(sheet.getByLabel(label, { exact: true })).toHaveValue(value)
  await expect(sheet.getByLabel(/^(Fell asleep|Woke up)$/)).toHaveCount(Object.keys(times).length)
}
/** Anything drawn past the right edge of the 400 px screen, as in when.spec.ts. */
const tooWide = (page: Page, root: string) =>
  page.locator(root).evaluate((el) => [...el.querySelectorAll('.when, .when *, .save-bar *')].filter((c) => c.getBoundingClientRect().right > window.innerWidth).map((c) => c.outerHTML.slice(0, 80)))

const logSleepTab = async (page: import('@playwright/test').Page) => {
  await page.getByRole('banner').getByRole('button', { name: 'Log', exact: true }).click()
  await page.getByRole('tab', { name: 'Sleep', exact: true }).click()
}

test('"Just now" on a 14h sleep warns first, and "Save anyway" saves', async ({ page }) => {
  const start = new Date(2026, 10, 20, 4, 40).getTime()
  await page.addInitScript(
    (data) => localStorage.setItem('calendaby.events.v1', data),
    JSON.stringify([{ id: 's1', kind: 'sleep', phase: 'start', at: start, loggedBy: 'Dad' }]),
  )
  await withoutAutoNight(page, NOW)
  await page.goto('/')
  await logSleepTab(page)
  await page.getByRole('button', { name: 'Woke up', exact: true }).click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Just now' }).click()
  await expect(sheet).toBeVisible()
  await expect(sheet.locator('output')).toContainText('longer than 13 hours')
  await expect(sheet.getByRole('button', { name: 'Just now' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/Asleep 14h/)).toBeVisible()
  await page.screenshot({ path: 'test-results/warn-sheet.png', animations: 'disabled' })
  expect(await tooWide(page, '.sheet')).toEqual([])
  await sheet.getByRole('button', { name: /Save anyway: woke up at/ }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByText('AWAKE', { exact: true })).toBeVisible()
  await expectSavedSleep(page, { 'Fell asleep': '04:40', 'Woke up': '18:40' })
})

test('a past sleep over 13h warns, and "Save anyway" saves it', async ({ page }) => {
  await page.goto('/')
  await logSleepTab(page)
  await page.getByLabel('Woke up', { exact: true }).fill('06:00')
  await page.getByLabel('Fell asleep', { exact: true }).fill('16:00')
  await expect(page.locator('output.sleep-warning')).toContainText('longer than 13 hours')
  await page.locator('output.sleep-warning').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/warn-log.png', animations: 'disabled' })
  expect(await tooWide(page, 'body')).toEqual([])
  await page.getByRole('button', { name: 'Save anyway' }).click()
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await expect(page.getByText(/Woke at 0?6:00/)).toBeVisible()
})

test('editing a sleep to over 13h warns, and "Save anyway" saves', async ({ page }) => {
  const at = (hour: number) => new Date(2026, 10, 20, hour, 0).getTime()
  await page.addInitScript(
    (data) => {
      if (!localStorage.getItem('calendaby.events.v1')) localStorage.setItem('calendaby.events.v1', data)
    },
    JSON.stringify([
      { id: 's1', kind: 'sleep', phase: 'start', at: at(15), loggedBy: 'Dad' },
      { id: 's2', kind: 'sleep', phase: 'end', at: at(16), loggedBy: 'Dad' },
    ]),
  )
  await withoutAutoNight(page, NOW)
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await page.getByRole('button', { name: /^Edit/ }).first().click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Fell asleep', { exact: true }).fill('01:00')
  await expect(sheet.locator('output.sleep-warning')).toContainText('longer than 13 hours')
  await expect(page.getByText(/Woke at (4|16):00/)).toBeVisible()
  await page.screenshot({ path: 'test-results/warn-edit.png', animations: 'disabled' })
  expect(await tooWide(page, '.sheet')).toEqual([])
  await sheet.getByRole('button', { name: 'Save anyway' }).click()
  await expect(sheet).toHaveCount(0)
  await expectSavedSleep(page, { 'Fell asleep': '01:00', 'Woke up': '16:00' })
})

test('editing the start of a running sleep to over 13h ago warns', async ({ page }) => {
  const start = new Date(2026, 10, 20, 17, 0).getTime()
  await page.addInitScript(
    (data) => localStorage.setItem('calendaby.events.v1', data),
    JSON.stringify([{ id: 's1', kind: 'sleep', phase: 'start', at: start, loggedBy: 'Dad' }]),
  )
  await withoutAutoNight(page, NOW)
  await page.goto('/')
  await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Timeline' }).click()
  await page.getByRole('button', { name: 'Edit this sleep' }).click()
  const sheet = page.getByRole('dialog')
  await expect(sheet.getByLabel('Woke up', { exact: true })).toHaveCount(0)
  await expect(sheet.locator('output.sleep-warning')).toBeEmpty()
  await sheet.getByLabel('Fell asleep', { exact: true }).fill('01:00')
  await expect(sheet.locator('output.sleep-warning')).toContainText('That is 17h 40m of sleep, longer than 13 hours')
  await expect(page.getByText(/has been asleep for 1h 40m/)).toBeVisible()
  await sheet.getByRole('button', { name: 'Save anyway' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(page.getByText(/has been asleep for 17h 40m/)).toBeVisible()
  await expectSavedSleep(page, { 'Fell asleep': '01:00' })
})

test('lowering the limit to 10 makes an 11h past sleep warn', async ({ page }) => {
  await page.goto('/')
  await openProfile(page)
  await page.getByLabel('Longest sleep before a warning (hours)').fill('10')
  await logSleepTab(page)
  await page.getByLabel('Woke up', { exact: true }).fill('12:00')
  await page.getByLabel('Fell asleep', { exact: true }).fill('01:00')
  await expect(page.locator('output.sleep-warning')).toContainText('longer than 10 hours')
})

test('an out-of-range limit goes back to the saved one on blur', async ({ page }) => {
  await page.goto('/')
  await openProfile(page)
  const box = page.getByLabel('Longest sleep before a warning (hours)')
  await box.fill('99')
  await box.blur()
  await expect(box).toHaveValue('13')
})

test('a sleep problem present at app open is notified once, not again after reload', async ({ page }) => {
  await page.context().grantPermissions(['notifications'])
  await page.addInitScript(() => {
    const record = (title: string) => {
      if (title.includes('check the sleep log')) sessionStorage.setItem('shown', String(Number(sessionStorage.getItem('shown') ?? 0) + 1))
    }
    class FakeNotification {
      static readonly permission = 'granted'
      static readonly requestPermission = () => Promise.resolve('granted')
      constructor(title: string) {
        record(title)
      }
    }
    Object.defineProperty(window, 'Notification', { value: FakeNotification, configurable: true })
    ServiceWorkerRegistration.prototype.showNotification = (title: string) => Promise.resolve(record(title))
  })
  const shown = () => page.evaluate(() => Number(sessionStorage.getItem('shown') ?? 0))
  await page.goto('/')
  await openProfile(page)
  await page.getByRole('button', { name: 'Enable smart reminders' }).click()
  await expect(page.getByRole('button', { name: 'Turn off reminders' })).toBeVisible()
  // The orphan wake-up arrives with the next open, through the first MVP's storage key.
  await page.evaluate(
    (data) => localStorage.setItem('calendaby.events.v1', data),
    JSON.stringify([{ id: 'o1', kind: 'sleep', phase: 'end', at: new Date(2026, 10, 20, 16, 0).getTime(), loggedBy: 'Dad' }]),
  )
  await page.reload()
  await expect(page.getByText('Sleep log needs a look')).toBeVisible()
  await expect.poll(shown).toBe(1)
  await page.reload()
  await expect(page.getByText('Sleep log needs a look')).toBeVisible()
  // Time for the settings and permission to load, after which a repeat would have been sent.
  await page.waitForTimeout(1500)
  expect(await shown()).toBe(1)
})
