import { expect, test } from '@playwright/test'

const NOW = new Date(2026, 10, 20, 18, 40)
const ago = (min: number) => NOW.getTime() - min * 60_000
const events = [
  { id: 'a', loggedBy: 'Dad', kind: 'feed', at: ago(50), method: 'bottle', milk: 'formula', amountMl: 90 },
  { id: 'b', loggedBy: 'Dad', kind: 'diaper', at: ago(80), contents: 'wet' },
  { id: 'c', loggedBy: 'Dad', kind: 'sleep', at: ago(200), phase: 'start' },
  { id: 'd', loggedBy: 'Dad', kind: 'sleep', at: ago(110), phase: 'end' },
]

for (const scheme of ['light', 'dark'] as const) {
  test(`look ${scheme}`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.emulateMedia({ colorScheme: scheme })
    await page.clock.setFixedTime(NOW)
    await page.addInitScript((data) => localStorage.setItem('calendaby.events.v1', data), JSON.stringify(events))
    await page.goto('/')
    await expect(page.locator('.card.last').first()).toBeVisible()
    await page.screenshot({ path: `test-results/look-${scheme}.png`, fullPage: true })
    const nav = page.getByRole('navigation', { name: 'Main' })
    await nav.getByRole('button', { name: 'Log' }).click()
    await page.getByRole('tab', { name: 'Diaper', exact: true }).click()
    await page.getByRole('button', { name: 'Wet', exact: true }).click()
    await page.screenshot({ path: `test-results/look-${scheme}-log.png` })
    await nav.getByRole('button', { name: 'Timeline' }).click()
    await expect(page.locator('.thread-dot').first()).toBeVisible()
    await page.screenshot({ path: `test-results/look-${scheme}-timeline.png` })
    await page.getByRole('button', { name: 'Profile' }).first().click()
    await page.getByRole('tab', { name: 'Plain', exact: true }).click()
    await nav.getByRole('button', { name: 'Today' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-bg', 'plain')
    await page.screenshot({ path: `test-results/look-${scheme}-plain.png` })
    expect(errors).toEqual([])
  })
}
